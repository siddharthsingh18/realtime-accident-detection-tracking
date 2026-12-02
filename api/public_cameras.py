import ipaddress
import json
import logging
import os
import socket
import urllib.error
import urllib.request
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import urljoin, urlparse

logger = logging.getLogger("TrafficMonitor.API.PublicCameras")

_ALLOWED_STREAM_SCHEMES = {"rtsp", "rtsps", "http", "https"}
_BLOCKED_HOSTNAMES = {"localhost", "localhost.localdomain", "metadata.google.internal"}
_SNAPSHOT_EXTENSIONS = (".jpg", ".jpeg", ".png", ".webp", ".bmp")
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


def _allow_private_stream_hosts() -> bool:
    return os.environ.get("ALLOW_PRIVATE_STREAM_HOSTS", "false").strip().lower() in (
        "1",
        "true",
        "yes",
    )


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
    """Return a respectful snapshot polling interval (in seconds) for the feed."""
    override = os.environ.get("SNAPSHOT_POLL_INTERVAL_S")
    if override:
        try:
            return max(1.0, float(override))
        except ValueError:
            pass
    lower_url = (url or "").strip().lower()
    # Public DOT JamCams / CWWP2 refresh every few minutes; avoid excessive polling.
    if "jamcams.tfl.gov.uk" in lower_url or "dot.ca.gov" in lower_url:
        return 60.0
    return 5.0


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


def fetch_tfl_jamcams(
    search: Optional[str] = None,
    limit: int = 12,
    mode: str = "video",
) -> List[Dict[str, Any]]:
    """Fetch active London road CCTV cameras from the public TfL JamCams feed."""
    url = os.environ.get("TFL_JAMCAMS_URL", "https://api.tfl.gov.uk/Place/Type/JamCam")
    try:
        payload = _fetch_json(url, timeout=10.0)
    except Exception as exc:
        logger.warning("TfL JamCams fetch failed: %s", exc)
        raise RuntimeError("TfL JamCams feed unreachable, try again later.") from exc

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

        results.append(
            {
                "id": safe_id[:48],
                "name": name,
                "source": stream_url,
                "lat": float(lat),
                "lng": float(lng),
                "heading": parse_heading_from_view(view),
                "notes": " • ".join(notes_parts),
                "settings_profile": {
                    "provider": "tfl_jamcams",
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
    try:
        payload = _fetch_json(url, timeout=10.0)
    except Exception as exc:
        logger.warning("Caltrans CWWP2 D%02d fetch failed: %s", district, exc)
        raise RuntimeError(
            "Caltrans feed unreachable, try again later or use TfL"
        ) from exc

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

        results.append(
            {
                "id": f"caltrans_d{district:02d}_{index}"[:48],
                "name": name,
                "source": stream_url,
                "lat": lat,
                "lng": lng,
                "heading": parse_heading_from_view(direction),
                "notes": " • ".join(notes_parts),
                "settings_profile": {
                    "provider": "caltrans",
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
