import ipaddress
import json
import logging
import os
import socket
import threading
import time
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import parse_qsl, urlencode, urljoin, urlparse, urlunparse

logger = logging.getLogger("TrafficMonitor.API.PublicCameras")

_ALLOWED_STREAM_SCHEMES = {"rtsp", "rtsps", "http", "https"}
_BLOCKED_HOSTNAMES = {"localhost", "localhost.localdomain", "metadata.google.internal"}
_SNAPSHOT_EXTENSIONS = (".jpg", ".jpeg", ".png", ".webp", ".bmp")
_SENSITIVE_QUERY_KEYS = {
    "app_key",
    "app_id",
    "api_key",
    "apikey",
    "key",
    "token",
    "access_token",
    "secret",
    "password",
    "sig",
    "signature",
}
_VALID_FEED_KINDS = {"live_stream", "looping_clip", "snapshot", "local_file"}
_CACHE_LOCK = threading.Lock()
_FEED_CACHE: Dict[str, Tuple[float, Any]] = {}
_PROVIDER_BACKOFF: Dict[str, Tuple[int, float]] = {}
_RFC1918_NETWORKS = (
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.168.0.0/16"),
)

_DIRECTION_HEADINGS = (
    ("NORTHEAST", 45.0),
    ("NORTHWEST", 315.0),
    ("SOUTHEAST", 135.0),
    ("SOUTHWEST", 225.0),
    ("NORTHBOUND", 0.0),
    ("SOUTHBOUND", 180.0),
    ("EASTBOUND", 90.0),
    ("WESTBOUND", 270.0),
    ("NORTH", 0.0),
    ("EAST", 90.0),
    ("SOUTH", 180.0),
    ("WEST", 270.0),
)


def redact_url(url: Optional[str]) -> str:
    """Strip userinfo credentials and sensitive query keys/tokens before logging or erroring."""
    if not url:
        return ""
    try:
        parsed = urlparse(url.strip())
    except Exception:
        return "<invalid-url>"
    netloc = parsed.netloc
    if "@" in netloc:
        _, host_part = netloc.rsplit("@", 1)
        netloc = f"***@{host_part}"
    redacted_query = ""
    if parsed.query:
        pairs = parse_qsl(parsed.query, keep_blank_values=True)
        masked = [
            (k, "***" if k.lower() in _SENSITIVE_QUERY_KEYS else v)
            for k, v in pairs
        ]
        redacted_query = urlencode(masked)
    return urlunparse((parsed.scheme, netloc, parsed.path, parsed.params, redacted_query, ""))


def clear_public_feed_cache() -> None:
    """Clear in-memory camera list cache and provider backoff state."""
    with _CACHE_LOCK:
        _FEED_CACHE.clear()
        _PROVIDER_BACKOFF.clear()


def _env_flag(name: str, default: bool = False) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes")


def _allow_private_stream_hosts() -> bool:
    return _env_flag("ALLOW_PRIVATE_STREAM_HOSTS", False)


def _is_rfc1918(ip: ipaddress._BaseAddress) -> bool:
    return isinstance(ip, ipaddress.IPv4Address) and any(
        ip in net for net in _RFC1918_NETWORKS
    )


def _validate_resolved_ip(ip: ipaddress._BaseAddress) -> None:
    """Reject loopback, link-local/metadata, unspecified, multicast, and disallowed private IPs."""
    if ip.is_loopback:
        raise ValueError("Loopback stream hosts are not permitted.")
    if ip.is_link_local:
        raise ValueError("Link-local and cloud metadata hosts are not permitted.")
    if ip.is_unspecified:
        raise ValueError("Unspecified stream hosts (0.0.0.0 / ::) are not permitted.")
    if ip.is_multicast:
        raise ValueError("Multicast stream hosts are not permitted.")

    if ip.is_private or not ip.is_global:
        if _allow_private_stream_hosts() and _is_rfc1918(ip):
            return
        raise ValueError(
            "Private or non-public stream hosts are not permitted "
            "(set ALLOW_PRIVATE_STREAM_HOSTS=true to allow RFC1918 LAN cameras)."
        )

    if ip.is_reserved:
        raise ValueError("Reserved stream hosts are not permitted.")


def _resolve_host_ips(hostname: str) -> List[ipaddress._BaseAddress]:
    """Resolve a hostname or literal IP to all concrete IP addresses."""
    stripped = hostname.strip("[]")
    try:
        return [ipaddress.ip_address(stripped)]
    except ValueError:
        pass

    try:
        infos = socket.getaddrinfo(stripped, None, type=socket.SOCK_STREAM)
    except OSError as exc:
        raise ValueError(f"Could not resolve stream hostname '{stripped}': {exc}") from exc

    ips: List[ipaddress._BaseAddress] = []
    for info in infos:
        sockaddr = info[4]
        if not sockaddr:
            continue
        addr_str = sockaddr[0].split("%")[0]
        try:
            ips.append(ipaddress.ip_address(addr_str))
        except ValueError:
            continue

    if not ips:
        raise ValueError(f"Hostname '{stripped}' did not resolve to any valid IP address.")
    return ips


def validate_stream_url(url: str) -> str:
    """Validate stream scheme, authority syntax, and resolved IP addresses against SSRF."""
    cleaned = (url or "").strip()
    if not cleaned or any(ch.isspace() for ch in cleaned):
        raise ValueError("Stream URL must be a non-empty URL without whitespace.")

    parsed = urlparse(cleaned)
    scheme = (parsed.scheme or "").lower()
    if scheme not in _ALLOWED_STREAM_SCHEMES:
        raise ValueError(
            f"Unsupported stream scheme '{scheme or 'none'}'. Use rtsp://, rtsps://, http://, or https://."
        )

    netloc = parsed.netloc or ""
    if "\\" in netloc:
        raise ValueError("Stream URL authority contains invalid characters.")

    if scheme in {"http", "https"} and "@" in netloc:
        raise ValueError("Credentials or '@' host masking in HTTP(S) stream URLs are not permitted.")
    if netloc.count("@") > 1:
        raise ValueError("Stream URL authority contains multiple '@' separators.")

    hostname = (parsed.hostname or "").strip().lower()
    if not hostname:
        raise ValueError("Stream URL must include a valid hostname or IP address.")
    if hostname in _BLOCKED_HOSTNAMES or hostname.endswith(".localhost"):
        raise ValueError(f"Stream host '{hostname}' is not permitted.")

    for ip in _resolve_host_ips(hostname):
        _validate_resolved_ip(ip)

    return cleaned


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Re-validate every HTTP redirect target against SSRF rules before following."""

    max_redirections = 3

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        resolved_target = urljoin(req.full_url, newurl)
        validate_stream_url(resolved_target)
        return super().redirect_request(req, fp, code, msg, headers, resolved_target)


def open_safe_url(
    url: str,
    timeout: float = 10.0,
    method: str = "GET",
    headers: Optional[Dict[str, str]] = None,
):
    """Open an HTTP(S) URL after SSRF validation and with redirect target re-validation."""
    safe_url = validate_stream_url(url)
    req_headers = {"User-Agent": "TrafficMonitor/1.0 (+https://github.com)"}
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(safe_url, headers=req_headers, method=method)
    opener = urllib.request.build_opener(_SafeRedirectHandler())
    return opener.open(req, timeout=timeout)


def resolve_safe_http_stream_url(url: str, timeout: float = 8.0) -> str:
    """Validate an HTTP(S) stream URL and ensure any redirects resolve to permitted hosts."""
    safe_url = validate_stream_url(url)
    parsed = urlparse(safe_url)
    if (parsed.scheme or "").lower() not in {"http", "https"}:
        return safe_url

    try:
        with open_safe_url(safe_url, timeout=timeout, method="HEAD") as resp:
            final_url = resp.geturl() or safe_url
            return validate_stream_url(final_url)
    except urllib.error.HTTPError as exc:
        if exc.code in (405, 501):
            with open_safe_url(safe_url, timeout=timeout, method="GET") as resp:
                final_url = resp.geturl() or safe_url
                return validate_stream_url(final_url)
        if 300 <= exc.code < 400:
            raise ValueError(f"Blocked unsafe redirect (HTTP {exc.code}).") from exc
        return safe_url
    except ValueError:
        raise
    except Exception:
        # Non-redirect connection issues are handled by the caller/capture layer.
        return safe_url


def is_stream_source(source: Optional[str]) -> bool:
    """Return True when a camera source string is a network stream URL."""
    if not isinstance(source, str):
        return False
    lower = source.strip().lower()
    return lower.startswith(("rtsp://", "rtsps://", "http://", "https://"))


def is_snapshot_url(url: str) -> bool:
    """Return True when an HTTP(S) URL points to a periodic image snapshot."""
    parsed = urlparse((url or "").strip())
    if (parsed.scheme or "").lower() not in {"http", "https"}:
        return False
    path = (parsed.path or "").lower()
    return path.endswith(_SNAPSHOT_EXTENSIONS)


def get_snapshot_poll_interval_s(url: str) -> float:
    """Return a respectful snapshot polling interval (in seconds) matching source refresh rates."""
    override = os.environ.get("SNAPSHOT_POLL_INTERVAL_S")
    if override:
        try:
            return max(1.0, float(override))
        except ValueError:
            pass
    lower_url = (url or "").strip().lower()
    # TfL JamCams stills refresh roughly every 3-5 minutes; poll no faster than 180 s.
    if "jamcams.tfl.gov.uk" in lower_url:
        return 180.0
    if "dot.ca.gov" in lower_url:
        return 60.0
    return 5.0


def classify_feed_kind(
    source: Optional[str],
    settings_profile: Optional[Dict[str, Any]] = None,
) -> str:
    """Classify a camera source as live_stream, looping_clip, snapshot, or local_file."""
    if isinstance(settings_profile, dict):
        explicit = settings_profile.get("feed_kind")
        if explicit in _VALID_FEED_KINDS:
            return str(explicit)
    if not is_stream_source(source):
        return "local_file"
    cleaned = (source or "").strip()
    if is_snapshot_url(cleaned):
        return "snapshot"
    path_lower = urlparse(cleaned).path.lower()
    if path_lower.endswith((".mp4", ".mov", ".avi", ".mkv")):
        return "looping_clip"
    return "live_stream"


def get_source_attribution(
    camera_id: str = "",
    source: Optional[str] = None,
    settings_profile: Optional[Dict[str, Any]] = None,
) -> Optional[str]:
    """Return the required attribution statement for external public data sources."""
    profile = settings_profile if isinstance(settings_profile, dict) else {}
    provider = str(profile.get("provider") or "").lower()
    lower_src = (source or "").lower()
    if provider == "tfl_jamcams" or camera_id.startswith("tfl_") or "jamcams.tfl.gov.uk" in lower_src:
        return "Powered by TfL Open Data"
    if provider == "caltrans" or camera_id.startswith("caltrans_") or "dot.ca.gov" in lower_src:
        return "Data provided by Caltrans CWWP2"
    attr = profile.get("attribution")
    return str(attr) if isinstance(attr, str) and attr.strip() else None


DEMO_ALERT_PREFIX = "DEMO FEED - real camera, automated detection, unverified"


def is_external_camera(
    camera_id: str = "",
    source: Optional[str] = None,
    settings_profile: Optional[Dict[str, Any]] = None,
) -> bool:
    """Return True when a camera originates from an external/public road feed or network URL."""
    profile = settings_profile if isinstance(settings_profile, dict) else {}
    if profile.get("is_external") is True:
        return True
    if str(profile.get("provider") or "").lower() in {"tfl_jamcams", "caltrans"}:
        return True
    if camera_id.startswith(("tfl_", "caltrans_")):
        return True
    return is_stream_source(source)


def infer_external_provider(
    camera_id: str = "",
    source: Optional[str] = None,
    settings_profile: Optional[Dict[str, Any]] = None,
) -> Optional[str]:
    """Identify the provider slug for an external camera, or None if not identifiable."""
    profile = settings_profile if isinstance(settings_profile, dict) else {}
    provider = str(profile.get("provider") or "").strip().lower()
    if provider:
        return provider
    lower_src = (source or "").lower()
    if camera_id.startswith("tfl_") or "jamcams.tfl.gov.uk" in lower_src or "api.tfl.gov.uk" in lower_src:
        return "tfl_jamcams"
    if camera_id.startswith("caltrans_") or "dot.ca.gov" in lower_src:
        return "caltrans"
    if is_external_camera(camera_id=camera_id, source=source, settings_profile=profile):
        return "custom_external"
    return None


def external_alerts_policy(
    camera_id: str = "",
    source: Optional[str] = None,
    settings_profile: Optional[Dict[str, Any]] = None,
    feed_kind: Optional[str] = None,
) -> Tuple[bool, bool]:
    """
    Return (allow_alerts, require_demo_label) for a camera.
    External feeds suppress outbound notifications by default unless enabled per camera
    or via EXTERNAL_FEED_ALLOW_ALERTS=true; whenever allowed, messages must carry
    DEMO_ALERT_PREFIX.
    """
    is_ext = is_external_camera(
        camera_id=camera_id, source=source, settings_profile=settings_profile
    ) or feed_kind in ("looping_clip", "snapshot")
    if not is_ext:
        return True, False
    profile = settings_profile if isinstance(settings_profile, dict) else {}
    allow = profile.get("allow_alerts") is True or _env_flag("EXTERNAL_FEED_ALLOW_ALERTS", False)
    return bool(allow), True


def external_evidence_storage_allowed(
    camera_id: str = "",
    source: Optional[str] = None,
    settings_profile: Optional[Dict[str, Any]] = None,
    feed_kind: Optional[str] = None,
) -> bool:
    """
    Return whether snapshots, clips, or dossier files may be persisted to disk.
    Disabled by default for external/public feeds unless explicitly allowed per source.
    """
    is_ext = is_external_camera(
        camera_id=camera_id, source=source, settings_profile=settings_profile
    ) or feed_kind in ("looping_clip", "snapshot")
    if not is_ext:
        return True
    profile = settings_profile if isinstance(settings_profile, dict) else {}
    provider = infer_external_provider(camera_id=camera_id, source=source, settings_profile=profile)
    allowed_sources = {
        s.strip().lower()
        for s in os.environ.get("EXTERNAL_FEED_ALLOW_EVIDENCE_SOURCES", "").split(",")
        if s.strip()
    }
    if provider and provider in allowed_sources:
        return True
    if _env_flag("EXTERNAL_FEED_SAVE_EVIDENCE", False) and (
        profile.get("save_evidence") is True or not allowed_sources
    ):
        return True
    return False


def parse_heading_from_view(view: Optional[str]) -> Optional[float]:
    """Infer compass heading in degrees from a camera view or direction label."""
    if not view:
        return None
    upper = view.upper()
    for token, degrees in _DIRECTION_HEADINGS:
        if token in upper:
            return degrees
    tokens = upper.replace("-", " ").replace("/", " ").split()
    short_map = {"N": 0.0, "NE": 45.0, "E": 90.0, "SE": 135.0, "S": 180.0, "SW": 225.0, "W": 270.0, "NW": 315.0}
    for tok in tokens:
        if tok in short_map:
            return short_map[tok]
    return None


def _fetch_json(url: str, timeout: float = 10.0) -> Any:
    with open_safe_url(
        url,
        timeout=timeout,
        headers={"Accept": "application/json"},
    ) as resp:
        return json.loads(resp.read().decode("utf-8"))


def _get_cached_feed(cache_key: str) -> Optional[Any]:
    ttl_s = max(0.0, float(os.environ.get("PUBLIC_CAMERAS_CACHE_TTL_S", "300")))
    if ttl_s <= 0:
        return None
    now = time.monotonic()
    with _CACHE_LOCK:
        entry = _FEED_CACHE.get(cache_key)
        if entry and (now - entry[0]) < ttl_s:
            return entry[1]
    return None


def _set_cached_feed(cache_key: str, payload: Any) -> None:
    with _CACHE_LOCK:
        _FEED_CACHE[cache_key] = (time.monotonic(), payload)


def _check_provider_backoff(provider_key: str) -> None:
    now = time.monotonic()
    with _CACHE_LOCK:
        entry = _PROVIDER_BACKOFF.get(provider_key)
        if entry and now < entry[1]:
            remaining = max(1, int(entry[1] - now))
            if provider_key == "caltrans":
                raise RuntimeError(
                    f"Caltrans feed unreachable, try again later or use TfL (retry in {remaining}s)."
                )
            raise RuntimeError(
                f"TfL JamCams feed unreachable, try again later (retry in {remaining}s)."
            )


def _record_provider_success(provider_key: str) -> None:
    with _CACHE_LOCK:
        _PROVIDER_BACKOFF.pop(provider_key, None)


def _record_provider_failure(provider_key: str, exc: Exception) -> None:
    retry_after = 0.0
    if isinstance(exc, urllib.error.HTTPError) and exc.headers:
        ra = exc.headers.get("Retry-After")
        if ra:
            try:
                retry_after = max(0.0, float(ra))
            except ValueError:
                pass
    with _CACHE_LOCK:
        prev_count, _ = _PROVIDER_BACKOFF.get(provider_key, (0, 0.0))
        failures = prev_count + 1
        delay = max(retry_after, min(300.0, 5.0 * (2 ** min(failures - 1, 5))))
        _PROVIDER_BACKOFF[provider_key] = (failures, time.monotonic() + delay)


def _build_tfl_url(base_url: str) -> str:
    app_key = (os.environ.get("TFL_APP_KEY") or "").strip()
    app_id = (os.environ.get("TFL_APP_ID") or "").strip()
    if not app_key and not app_id:
        return base_url
    parsed = urlparse(base_url)
    params = dict(parse_qsl(parsed.query, keep_blank_values=True))
    if app_key:
        params["app_key"] = app_key
    if app_id:
        params["app_id"] = app_id
    return urlunparse((parsed.scheme, parsed.netloc, parsed.path, parsed.params, urlencode(params), ""))


def fetch_tfl_jamcams(
    search: Optional[str] = None,
    limit: int = 12,
    mode: str = "video",
) -> List[Dict[str, Any]]:
    """Fetch active London road CCTV cameras from the public TfL JamCams feed."""
    base_url = os.environ.get("TFL_JAMCAMS_URL", "https://api.tfl.gov.uk/Place/Type/JamCam")
    require_key = os.environ.get("TFL_REQUIRE_APP_KEY", "false").strip().lower() in ("1", "true", "yes")
    if require_key and not (os.environ.get("TFL_APP_KEY") or "").strip():
        raise RuntimeError(
            "TFL_APP_KEY is required when TFL_REQUIRE_APP_KEY=true. Register at https://api-portal.tfl.gov.uk/."
        )

    cache_key = f"tfl_jamcams:{redact_url(base_url)}"
    payload = _get_cached_feed(cache_key)
    if payload is None:
        _check_provider_backoff("tfl_jamcams")
        request_url = _build_tfl_url(base_url)
        try:
            payload = _fetch_json(request_url, timeout=10.0)
        except Exception as exc:
            _record_provider_failure("tfl_jamcams", exc)
            logger.warning("TfL JamCams fetch failed (%s): %s", redact_url(request_url), type(exc).__name__)
            raise RuntimeError("TfL JamCams feed unreachable, try again later.") from exc
        _record_provider_success("tfl_jamcams")
        _set_cached_feed(cache_key, payload)

    if not isinstance(payload, list):
        raise RuntimeError("Unexpected response format from TfL JamCams API.")

    query = (search or "").strip().lower()
    results: List[Dict[str, Any]] = []

    for place in payload:
        props = {
            p.get("key"): p.get("value")
            for p in place.get("additionalProperties", [])
            if p.get("key")
        }
        if str(props.get("available", "")).lower() != "true":
            continue

        lat = place.get("lat")
        lng = place.get("lon")
        if not isinstance(lat, (int, float)) or not isinstance(lng, (int, float)):
            continue

        video_url = (props.get("videoUrl") or "").strip()
        image_url = (props.get("imageUrl") or "").strip()
        stream_url = image_url if mode == "snapshot" else (video_url or image_url)
        if not stream_url:
            continue

        raw_id = str(place.get("id") or "")
        safe_id = "tfl_" + "".join(ch if ch.isalnum() else "_" for ch in raw_id.replace("JamCams_", "")).strip("_")
        name = str(place.get("commonName") or safe_id).strip()
        view = str(props.get("view") or "").strip()

        if query:
            haystack = f"{name} {view} {raw_id}".lower()
            if query not in haystack:
                continue

        notes_parts = ["TfL JamCams (London Road CCTV)"]
        if view:
            notes_parts.append(f"View: {view}")

        feed_kind = classify_feed_kind(stream_url)
        results.append(
            {
                "id": safe_id[:48],
                "name": name,
                "source": stream_url,
                "lat": float(lat),
                "lng": float(lng),
                "heading": parse_heading_from_view(view),
                "notes": " • ".join(notes_parts),
                "feed_kind": feed_kind,
                "attribution": "Powered by TfL Open Data",
                "settings_profile": {
                    "provider": "tfl_jamcams",
                    "is_external": True,
                    "feed_kind": feed_kind,
                    "attribution": "Powered by TfL Open Data",
                    "snapshot_url": image_url or None,
                    "video_url": video_url or None,
                    "view": view or None,
                },
            }
        )
        if len(results) >= limit:
            break

    return results


def fetch_caltrans_cameras(
    district: int = 7,
    search: Optional[str] = None,
    limit: int = 12,
    mode: str = "video",
) -> List[Dict[str, Any]]:
    """Fetch active California highway CCTV cameras from Caltrans CWWP2 district JSON."""
    url = (
        f"https://cwwp2.dot.ca.gov/data/d{district}/cctv/cctvStatusD{district:02d}.json"
    )
    cache_key = f"caltrans_d{district:02d}"
    payload = _get_cached_feed(cache_key)
    if payload is None:
        _check_provider_backoff("caltrans")
        try:
            payload = _fetch_json(url, timeout=10.0)
        except Exception as exc:
            _record_provider_failure("caltrans", exc)
            logger.warning("Caltrans CWWP2 D%02d fetch failed: %s", district, type(exc).__name__)
            raise RuntimeError(
                "Caltrans feed unreachable, try again later or use TfL"
            ) from exc
        _record_provider_success("caltrans")
        _set_cached_feed(cache_key, payload)

    items = payload.get("data", []) if isinstance(payload, dict) else []

    query = (search or "").strip().lower()
    results: List[Dict[str, Any]] = []

    for entry in items:
        cctv = entry.get("cctv", {}) if isinstance(entry, dict) else {}
        if str(cctv.get("inService", "")).lower() != "true":
            continue

        loc = cctv.get("location", {})
        try:
            lat = float(loc.get("latitude"))
            lng = float(loc.get("longitude"))
        except (TypeError, ValueError):
            continue

        img_data = cctv.get("imageData", {})
        static_data = img_data.get("static", {})
        video_url = str(img_data.get("streamingVideoURL") or "").strip()
        image_url = str(static_data.get("currentImageURL") or "").strip()
        stream_url = image_url if mode == "snapshot" else (video_url or image_url)
        if not stream_url:
            continue

        index = str(cctv.get("index") or len(results) + 1)
        name = str(loc.get("locationName") or f"Caltrans D{district:02d} #{index}").strip()
        direction = str(loc.get("direction") or "").strip()
        route = str(loc.get("route") or "").strip()

        if query:
            haystack = f"{name} {route} {direction} {index}".lower()
            if query not in haystack:
                continue

        notes_parts = [f"Caltrans D{district:02d}"]
        if route:
            notes_parts.append(route)
        if direction:
            notes_parts.append(direction)

        feed_kind = classify_feed_kind(stream_url)
        results.append(
            {
                "id": f"caltrans_d{district:02d}_{index}"[:48],
                "name": name,
                "source": stream_url,
                "lat": lat,
                "lng": lng,
                "heading": parse_heading_from_view(direction),
                "notes": " • ".join(notes_parts),
                "feed_kind": feed_kind,
                "attribution": "Data provided by Caltrans CWWP2",
                "settings_profile": {
                    "provider": "caltrans",
                    "is_external": True,
                    "feed_kind": feed_kind,
                    "attribution": "Data provided by Caltrans CWWP2",
                    "district": district,
                    "snapshot_url": image_url or None,
                    "video_url": video_url or None,
                    "direction": direction or None,
                },
            }
        )
        if len(results) >= limit:
            break

    return results
