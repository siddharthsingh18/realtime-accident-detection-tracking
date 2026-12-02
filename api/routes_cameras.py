import os
from typing import List, Optional
from fastapi import APIRouter, HTTPException
from api import db
from api.models import (
    CameraItem,
    CameraUpdateRequest,
    CameraCalibrationData,
    CameraCalibrationRequest,
    PublicCameraImportRequest,
    PublicCameraImportResponse,
)
from api.public_cameras import (
    fetch_caltrans_cameras,
    fetch_tfl_jamcams,
    validate_stream_url,
)
from src.calibration import load_camera_calibration, HomographyCalibrator

router = APIRouter(prefix="/api/cameras", tags=["cameras"])


@router.get("", response_model=List[CameraItem])
def list_cameras():
    cams = db.list_cameras()
    return [CameraItem(**c) for c in cams]


@router.post("/import-public", response_model=PublicCameraImportResponse)
def import_public_cameras(body: PublicCameraImportRequest):
    """Fetch real public road CCTV cameras and upsert them into the camera registry."""
    try:
        if body.provider == "tfl_jamcams":
            fetched = fetch_tfl_jamcams(search=body.search, limit=body.limit, mode=body.mode)
        else:
            fetched = fetch_caltrans_cameras(
                district=body.district,
                search=body.search,
                limit=body.limit,
                mode=body.mode,
            )
    except Exception as e:
        raise HTTPException(status_code=502, detail=str(e))

    saved: List[CameraItem] = []
    for item in fetched:
        try:
            safe_source = validate_stream_url(item["source"])
        except ValueError as e:
            raise HTTPException(status_code=400, detail=f"Imported camera URL rejected: {e}")

        profile = dict(item.get("settings_profile") or {})
        for url_key in ("snapshot_url", "video_url"):
            if isinstance(profile.get(url_key), str) and profile[url_key]:
                try:
                    profile[url_key] = validate_stream_url(profile[url_key])
                except ValueError:
                    profile[url_key] = None

        existing = db.get_camera(item["id"])
        merged_profile = dict(existing.get("settings_profile") or {}) if existing else {}
        merged_profile.update(profile)
        cam = db.upsert_camera(
            camera_id=item["id"],
            name=item["name"],
            source=safe_source,
            lat=item["lat"],
            lng=item["lng"],
            heading=item.get("heading"),
            notes=item.get("notes"),
            feed_kind=item.get("feed_kind"),
            attribution=item.get("attribution"),
            settings_profile=merged_profile,
            ignore_region=(existing.get("ignore_region") if existing else None) or [],
        )
        saved.append(CameraItem(**cam))

    return PublicCameraImportResponse(
        provider=body.provider,
        imported_count=len(saved),
        cameras=saved,
    )


@router.get("/{camera_id}", response_model=CameraItem)
def get_camera(camera_id: str):
    cam = db.get_camera(camera_id)
    if not cam:
        raise HTTPException(status_code=404, detail=f"Camera '{camera_id}' not found.")
    return CameraItem(**cam)


@router.put("/{camera_id}", response_model=CameraItem)
def update_camera(camera_id: str, body: CameraUpdateRequest):
    source = (body.source or "").strip()
    if "://" in source:
        try:
            source = validate_stream_url(source)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e))

    cam = db.upsert_camera(
        camera_id=camera_id,
        name=body.name,
        source=source,
        lat=body.lat,
        lng=body.lng,
        heading=body.heading,
        notes=body.notes,
        feed_kind=body.feed_kind,
        attribution=body.attribution,
        settings_profile=body.settings_profile,
        ignore_region=body.ignore_region,
    )
    return CameraItem(**cam)


@router.delete("/{camera_id}")
def delete_camera(camera_id: str):
    success = db.delete_camera(camera_id)
    if not success:
        raise HTTPException(status_code=404, detail=f"Camera '{camera_id}' not found.")
    return {"status": "ok", "message": f"Camera '{camera_id}' removed."}


@router.get("/{camera_id}/calibration", response_model=CameraCalibrationData)
def get_camera_calibration(camera_id: str):
    calibrator = load_camera_calibration(camera_id)
    if not calibrator:
        raise HTTPException(status_code=404, detail=f"No calibration found for camera '{camera_id}'.")
    return CameraCalibrationData(**calibrator.to_dict())


@router.put("/{camera_id}/calibration", response_model=CameraCalibrationData)
def set_camera_calibration(camera_id: str, body: CameraCalibrationRequest):
    try:
        calibrator = HomographyCalibrator(
            camera_id=camera_id,
            image_points=body.image_points,
            ground_points=body.ground_points,
        )
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid calibration parameters: {e}")

    calib_file = os.path.join("calibration", f"{camera_id}.json")
    calibrator.save(calib_file)
    return CameraCalibrationData(**calibrator.to_dict())


@router.delete("/{camera_id}/calibration")
def delete_camera_calibration(camera_id: str):
    calib_file = os.path.join("calibration", f"{camera_id}.json")
    if os.path.exists(calib_file):
        os.remove(calib_file)
        return {"status": "ok", "message": f"Calibration for camera '{camera_id}' deleted."}
    raise HTTPException(status_code=404, detail=f"No calibration found for camera '{camera_id}'.")


