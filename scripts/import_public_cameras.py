#!/usr/bin/env python3
"""
Controlled CLI utility to import or remove public road-camera feeds.

Safety limits:
- Default import limit is 5 cameras; hard maximum is 10 cameras.
- Every imported camera is assigned its honest `feed_kind` (`looping_clip`,
  `snapshot`, or `live_stream`) and required `attribution`.
- Imported cameras stay idle until opened in the UI (subject to the 4-session cap).
- Does NOT run automatically; invoke explicitly only after reviewing docs/data-sources.md.
"""

import argparse
import os
import sys
from typing import Any, Dict, List, Optional

# Ensure project root is importable when invoked as `python scripts/import_public_cameras.py`
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from api import db
from api.public_cameras import (
    classify_feed_kind,
    fetch_caltrans_cameras,
    fetch_tfl_jamcams,
    get_source_attribution,
    is_external_camera,
    redact_url,
    validate_stream_url,
)

DEFAULT_IMPORT_LIMIT = 5
MAX_IMPORT_LIMIT = 10


def import_public_cameras(
    provider: str = "tfl",
    limit: int = DEFAULT_IMPORT_LIMIT,
    mode: str = "video",
    district: str = "D7",
) -> List[Dict[str, Any]]:
    """Fetch, validate, and upsert up to `limit` public cameras (hard maximum 10)."""
    if limit < 1 or limit > MAX_IMPORT_LIMIT:
        raise ValueError(f"Import limit must be between 1 and {MAX_IMPORT_LIMIT} (got {limit}).")

    db.init_db()
    if provider == "tfl":
        fetched = fetch_tfl_jamcams(limit=limit, mode=mode)
    elif provider == "caltrans":
        fetched = fetch_caltrans_cameras(district=district, limit=limit)
    else:
        raise ValueError(f"Unsupported provider '{provider}'. Expected 'tfl' or 'caltrans'.")

    saved: List[Dict[str, Any]] = []
    for item in fetched[:MAX_IMPORT_LIMIT]:
        safe_source = validate_stream_url(item["source"])
        profile = dict(item.get("settings_profile") or {})
        profile["is_external"] = True
        for url_key in ("snapshot_url", "video_url"):
            if isinstance(profile.get(url_key), str) and profile[url_key]:
                try:
                    profile[url_key] = validate_stream_url(profile[url_key])
                except ValueError:
                    profile[url_key] = None

        feed_kind = item.get("feed_kind") or classify_feed_kind(safe_source, profile)
        attribution = item.get("attribution") or get_source_attribution(item["id"], safe_source, profile)
        existing = db.get_camera(item["id"])
        merged_profile = dict(existing.get("settings_profile") or {}) if existing else {}
        merged_profile.update(profile)

        cam = db.upsert_camera(
            camera_id=item["id"],
            name=item["name"],
            source=safe_source,
            lat=item.get("lat"),
            lng=item.get("lng"),
            heading=item.get("heading"),
            notes=item.get("notes"),
            feed_kind=feed_kind,
            attribution=attribution,
            settings_profile=merged_profile,
            ignore_region=(existing.get("ignore_region") if existing else None) or [],
        )
        saved.append(cam)
    return saved


def remove_public_cameras(
    provider: str = "all",
    camera_ids: Optional[List[str]] = None,
) -> List[str]:
    """Remove imported public/external cameras by ID or provider ('tfl', 'caltrans', or 'all')."""
    db.init_db()
    removed: List[str] = []
    if camera_ids:
        for cid in camera_ids:
            if db.delete_camera(cid):
                removed.append(cid)
        return removed

    for cam in db.list_cameras():
        cid = cam["id"]
        profile = cam.get("settings_profile") or {}
        cam_provider = str(profile.get("provider") or "").lower()
        is_tfl = cid.startswith("tfl_") or cam_provider == "tfl_jamcams"
        is_caltrans = cid.startswith("caltrans_") or cam_provider == "caltrans"
        is_ext = is_external_camera(cid, cam.get("source"), profile)

        matches = (
            (provider == "tfl" and is_tfl)
            or (provider == "caltrans" and is_caltrans)
            or (provider == "all" and (is_tfl or is_caltrans or is_ext))
        )
        if matches and db.delete_camera(cid):
            removed.append(cid)
    return removed


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Import or remove public road-camera feeds (max 10 cameras per import)."
    )
    sub = parser.add_subparsers(dest="command", required=True)

    imp = sub.add_parser("import", help="Import public cameras (default 5, hard max 10).")
    imp.add_argument("--provider", choices=["tfl", "caltrans"], default="tfl")
    imp.add_argument(
        "--limit",
        type=int,
        default=DEFAULT_IMPORT_LIMIT,
        help=f"Number of cameras to import (1..{MAX_IMPORT_LIMIT}, default {DEFAULT_IMPORT_LIMIT}).",
    )
    imp.add_argument("--mode", choices=["video", "snapshot", "any"], default="video")
    imp.add_argument("--district", default="D7", help="Caltrans district code (e.g. D7, D4).")

    rem = sub.add_parser("remove", help="Remove previously imported public cameras.")
    rem.add_argument("--provider", choices=["tfl", "caltrans", "all"], default="all")
    rem.add_argument("--id", action="append", dest="ids", help="Specific camera ID to remove (repeatable).")
    return parser


def main(argv: Optional[List[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    if args.command == "import":
        if args.limit < 1 or args.limit > MAX_IMPORT_LIMIT:
            parser.error(f"--limit must be between 1 and {MAX_IMPORT_LIMIT} (got {args.limit})")
        cams = import_public_cameras(
            provider=args.provider,
            limit=args.limit,
            mode=args.mode,
            district=args.district,
        )
        print(f"Imported {len(cams)} camera(s) from {args.provider} (all idle until opened):")
        for c in cams:
            print(
                f"  - {c['id']} | {c['name']} | feed_kind={c.get('feed_kind')} "
                f"| attribution={c.get('attribution')} | source={redact_url(c.get('source'))}"
            )
        return 0

    if args.command == "remove":
        removed = remove_public_cameras(provider=args.provider, camera_ids=args.ids)
        print(f"Removed {len(removed)} camera(s): {', '.join(removed) if removed else 'none'}")
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
