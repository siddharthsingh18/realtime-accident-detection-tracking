import React from "react";
import { Badge } from "./ui";
import { CameraItem, FeedKind } from "../api/types";

export function resolveFeedKind(camera?: Pick<CameraItem, "source" | "feed_kind"> | null): FeedKind {
  if (camera?.feed_kind) return camera.feed_kind;
  const src = (camera?.source || "").trim().toLowerCase();
  if (!/^(rtsp|rtsps|http|https):\/\//.test(src)) return "local_file";
  const path = src.split("?")[0];
  if (/\.(jpg|jpeg|png|webp|bmp)$/.test(path)) return "snapshot";
  if (/\.(mp4|mov|avi|mkv)$/.test(path)) return "looping_clip";
  return "live_stream";
}

export function resolveCameraAttribution(
  camera?: Pick<CameraItem, "id" | "source" | "attribution" | "settings_profile"> | null
): string | null {
  if (!camera) return null;
  if (camera.attribution) return camera.attribution;
  const provider = String(camera.settings_profile?.provider || "").toLowerCase();
  const src = (camera.source || "").toLowerCase();
  if (provider === "tfl_jamcams" || camera.id.startsWith("tfl_") || src.includes("jamcams.tfl.gov.uk")) {
    return "Powered by TfL Open Data";
  }
  if (provider === "caltrans" || camera.id.startsWith("caltrans_") || src.includes("dot.ca.gov")) {
    return "Data provided by Caltrans CWWP2";
  }
  return null;
}

export const FEED_KIND_LABELS: Record<FeedKind, string> = {
  live_stream: "Live stream",
  looping_clip: "Looping clip, not live",
  snapshot: "Snapshot mode, not live",
  local_file: "Local file",
};

interface FeedKindBadgeProps {
  feedKind: FeedKind;
  size?: "sm" | "md";
}

export const FeedKindBadge: React.FC<FeedKindBadgeProps> = ({ feedKind, size = "sm" }) => {
  const variant =
    feedKind === "live_stream"
      ? "info"
      : feedKind === "looping_clip" || feedKind === "snapshot"
      ? "warning"
      : "neutral";

  return (
    <Badge variant={variant} size={size}>
      {FEED_KIND_LABELS[feedKind]}
    </Badge>
  );
};
