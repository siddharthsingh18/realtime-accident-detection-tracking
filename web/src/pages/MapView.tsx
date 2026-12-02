import React, { useEffect, useRef, useState, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

import { useSessionStore } from "../store/useSessionStore";
import { useShallow } from "zustand/react/shallow";
import { api } from "../api/client";
import { CameraItem, IncidentItem } from "../api/types";
import {
  getSavedMapSettings,
  getTileProviderConfig,
  isAvailableProvider,
  MAP_CONFIG,
  MAP_PROVIDER_LABELS,
  MapProvider,
  MapSettings,
  saveMapSettings,
  saveProviderForSession,
  TileFallbackController,
  validateTileUrl,
} from "../config/mapConfig";
import { GlassCard } from "../components/ui/GlassCard";
import { PublicCameraImportModal } from "../components/PublicCameraImportModal";
import {
  FEED_KIND_LABELS,
  FeedKindBadge,
  resolveCameraAttribution,
  resolveFeedKind,
} from "../components/FeedKindBadge";

import {
  MapPin,
  AlertTriangle,
  Flame,
  Clock,
  Maximize2,
  Radio,
  WifiOff,
  Compass,
  Settings2,
  X,
  Globe,
} from "lucide-react";

type TimeRangeFilter = "1h" | "24h" | "7d";

export const MapView: React.FC = () => {
  const navigate = useNavigate();
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const attributionControlRef = useRef<L.Control.Attribution | null>(null);
  const attributionRef = useRef<string | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const fovLayerRef = useRef<L.LayerGroup | null>(null);
  const incidentsLayerRef = useRef<L.LayerGroup | null>(null);
  const heatLayerRef = useRef<L.LayerGroup | null>(null);

  const [cameras, setCameras] = useState<CameraItem[]>([]);
  const [historicalIncidents, setHistoricalIncidents] = useState<IncidentItem[]>([]);
  const [timeFilter, setTimeFilter] = useState<TimeRangeFilter>("24h");
  const [zoomLevel, setZoomLevel] = useState(MAP_CONFIG.defaultZoom);
  const [showCameras, setShowCameras] = useState(true);
  const [showIncidents, setShowIncidents] = useState(true);
  const [showFovCones, setShowFovCones] = useState(true);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(
    () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  );
  const [mapSettings, setMapSettings] = useState<MapSettings>(() => getSavedMapSettings());
  const [activeProvider, setActiveProvider] = useState<MapProvider>(() => getSavedMapSettings().provider);
  const fallbackControllerRef = useRef(new TileFallbackController(activeProvider));
  const [fallbackNotice, setFallbackNotice] = useState<{ failed: MapProvider; active: MapProvider } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedEntity, setSelectedEntity] = useState<{ type: "camera" | "incident"; data: any } | null>(null);
  const [draftProvider, setDraftProvider] = useState<MapProvider>(activeProvider);
  const [draftTileUrl, setDraftTileUrl] = useState(mapSettings.customTileUrl);
  const [draftAttribution, setDraftAttribution] = useState(mapSettings.customAttribution);
  const [rememberCustomOnDevice, setRememberCustomOnDevice] = useState(false);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);

  // Store subscriptions
  const {
    cameraTelemetry,
    cameraStatus,
    effectsQuality,
    theme,
    setAlertDrawerOpen,
    setActiveAttributions,
  } = useSessionStore(
    useShallow((s) => ({
      cameraTelemetry: s.cameraTelemetry,
      cameraStatus: s.cameraStatus,
      effectsQuality: s.effectsQuality,
      theme: s.theme,
      setAlertDrawerOpen: s.setAlertDrawerOpen,
      setActiveAttributions: s.setActiveAttributions,
    }))
  );

  useEffect(() => {
    const attrs = cameras
      .map((c) => resolveCameraAttribution(c))
      .filter((a): a is string => Boolean(a));
    setActiveAttributions(attrs);
    return () => setActiveAttributions([]);
  }, [cameras, setActiveAttributions]);
  const isUserInteractingRef = useRef<boolean>(false);
  const lastEasedCameraRef = useRef<string | null>(null);
  const allowMotion = effectsQuality !== "off" && !prefersReducedMotion;
  const isLightTheme = theme === "light";

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setPrefersReducedMotion(query.matches);
    updatePreference();
    query.addEventListener("change", updatePreference);
    return () => query.removeEventListener("change", updatePreference);
  }, []);

  // 1. Fetch Cameras and Historical Incidents
  const loadData = useCallback(async () => {
    try {
      const [cams, incs] = await Promise.all([
        api.getCameras(),
        api.getIncidents({ limit: 200 }),
      ]);
      setCameras(cams);
      setHistoricalIncidents(incs.items);
    } catch (err) {
      console.warn("Failed to load map data:", err);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // 2. Initialize Leaflet Map
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: MAP_CONFIG.defaultCenter,
      zoom: MAP_CONFIG.defaultZoom,
      minZoom: MAP_CONFIG.minZoom,
      maxZoom: 22,
      zoomControl: false,
      zoomAnimation: allowMotion,
      attributionControl: false,
    });

    // Custom tactical zoom control on bottom right
    L.control.zoom({ position: "bottomright" }).addTo(map);

    // Custom attribution control on bottom left
    attributionControlRef.current = L.control
      .attribution({ position: "bottomleft", prefix: false })
      .addTo(map);

    // Layer groups for clean management
    fovLayerRef.current = L.layerGroup().addTo(map);
    heatLayerRef.current = L.layerGroup().addTo(map);
    incidentsLayerRef.current = L.layerGroup().addTo(map);
    markersLayerRef.current = L.layerGroup().addTo(map);

    // Track user drag/zoom interactions to avoid stealing control
    map.on("dragstart", () => {
      isUserInteractingRef.current = true;
    });
    map.on("dragend", () => {
      setTimeout(() => {
        isUserInteractingRef.current = false;
      }, 3000);
    });
    map.on("zoomstart", () => {
      isUserInteractingRef.current = true;
    });
    map.on("zoomend", () => {
      setZoomLevel(map.getZoom());
      setTimeout(() => {
        isUserInteractingRef.current = false;
      }, 3000);
    });

    mapInstanceRef.current = map;

    return () => {
      map.remove();
      mapInstanceRef.current = null;
      tileLayerRef.current = null;
      attributionControlRef.current = null;
      attributionRef.current = null;
    };
  }, [allowMotion]);

  useEffect(() => {
    const map = mapInstanceRef.current;
    const attributionControl = attributionControlRef.current;
    if (!map || !attributionControl) return;

    if (tileLayerRef.current) {
      tileLayerRef.current.removeFrom(map);
      tileLayerRef.current = null;
    }

    const tileConfig = getTileProviderConfig(
      activeProvider,
      mapSettings.customTileUrl,
      mapSettings.customAttribution
    );
    if (attributionRef.current) attributionControl.removeAttribution(attributionRef.current);
    const attribution =
      tileConfig?.attribution ??
      (activeProvider === "grid" ? "Offline grid — no tile requests" : "Tile provider unavailable");
    attributionControl.addAttribution(attribution);
    attributionRef.current = attribution;
    map.setMaxZoom(tileConfig?.options.maxZoom ?? 22);

    if (!tileConfig) return;

    const tileLayer = L.tileLayer(tileConfig.url, tileConfig.options);
    tileLayer.on("tileload", () => {
      fallbackControllerRef.current.recordSuccess(activeProvider);
    });
    tileLayer.on("tileerror", () => {
      const nextProvider = fallbackControllerRef.current.recordFailure(activeProvider);
      if (!nextProvider) return;
      setFallbackNotice({ failed: activeProvider, active: nextProvider });
      setActiveProvider(nextProvider);
      setMapSettings((current) => ({ ...current, provider: nextProvider }));
      saveProviderForSession(nextProvider);
    });
    tileLayer.addTo(map);
    tileLayerRef.current = tileLayer;
  }, [activeProvider, allowMotion, mapSettings.customAttribution, mapSettings.customTileUrl]);

  const openTileSettings = () => {
    setDraftProvider(activeProvider);
    setDraftTileUrl(mapSettings.customTileUrl);
    setDraftAttribution(mapSettings.customAttribution);
    setSettingsError(null);
    setSettingsOpen(true);
  };

  const applyTileSettings = () => {
    if (draftProvider === "custom" && !validateTileUrl(draftTileUrl).valid) {
      setSettingsError(validateTileUrl(draftTileUrl).error ?? "Enter a valid HTTPS tile URL.");
      return;
    }
    if (!isAvailableProvider(draftProvider, draftTileUrl)) {
      setSettingsError(`${MAP_PROVIDER_LABELS[draftProvider]} requires a configured public frontend key.`);
      return;
    }

    const nextSettings = {
      provider: draftProvider,
      customTileUrl: draftTileUrl,
      customAttribution: draftAttribution,
    };
    fallbackControllerRef.current.selectManually(draftProvider);
    saveMapSettings(nextSettings, rememberCustomOnDevice);
    setMapSettings(nextSettings);
    setActiveProvider(draftProvider);
    setFallbackNotice(null);
    setSettingsError(null);
    setSettingsOpen(false);
  };

  // Filter historical incidents by selected timeframe
  const filteredIncidents = useMemo(() => {
    const now = Date.now();
    const windowMs =
      timeFilter === "1h"
        ? 3600 * 1000
        : timeFilter === "24h"
        ? 24 * 3600 * 1000
        : 7 * 24 * 3600 * 1000;

    return historicalIncidents.filter((inc) => {
      const incTime = new Date(inc.confirmed_at).getTime();
      return !isNaN(incTime) && now - incTime <= windowMs;
    });
  }, [historicalIncidents, timeFilter]);

  // Helper: compute field-of-view cone polygon points from heading
  const computeFovPoints = useCallback(
    (lat: number, lng: number, heading: number, fovAngle = 55, distanceMeters = 140) => {
      // Rough meter-to-degree conversions for local projection
      const latOffsetPerMeter = 1 / 111111;
      const lngOffsetPerMeter = 1 / (111111 * Math.cos((lat * Math.PI) / 180));

      const halfFov = fovAngle / 2;
      const startAngle = (heading - halfFov) * (Math.PI / 180);
      const endAngle = (heading + halfFov) * (Math.PI / 180);
      const midAngle = heading * (Math.PI / 180);

      const p0: [number, number] = [lat, lng];
      const p1: [number, number] = [
        lat + Math.cos(startAngle) * distanceMeters * latOffsetPerMeter,
        lng + Math.sin(startAngle) * distanceMeters * lngOffsetPerMeter,
      ];
      const pArc: [number, number] = [
        lat + Math.cos(midAngle) * (distanceMeters * 1.08) * latOffsetPerMeter,
        lng + Math.sin(midAngle) * (distanceMeters * 1.08) * lngOffsetPerMeter,
      ];
      const p2: [number, number] = [
        lat + Math.cos(endAngle) * distanceMeters * latOffsetPerMeter,
        lng + Math.sin(endAngle) * distanceMeters * lngOffsetPerMeter,
      ];

      return [p0, p1, pArc, p2];
    },
    []
  );

  // 3. Render Markers, FOV Cones, Clusters, and Heatmap
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const markersGroup = markersLayerRef.current;
    const fovGroup = fovLayerRef.current;
    const incGroup = incidentsLayerRef.current;
    const heatGroup = heatLayerRef.current;

    if (!markersGroup || !fovGroup || !incGroup || !heatGroup) return;

    markersGroup.clearLayers();
    fovGroup.clearLayers();
    incGroup.clearLayers();
    heatGroup.clearLayers();

    const shouldCluster = zoomLevel <= 12;

    // A. Render Cameras
    if (showCameras) {
      const validCameras = cameras.filter(
        (c) => typeof c.lat === "number" && typeof c.lng === "number"
      );

      if (shouldCluster && validCameras.length > 2) {
        // Group cameras into a cluster badge
        const clusterLat =
          validCameras.reduce((acc, c) => acc + (c.lat || 0), 0) / validCameras.length;
        const clusterLng =
          validCameras.reduce((acc, c) => acc + (c.lng || 0), 0) / validCameras.length;

        const hasAnyIncident = validCameras.some((c) => {
          const tel = cameraTelemetry[c.id];
          return tel && tel.confirmed_accidents > 0;
        });

        const clusterIcon = L.divIcon({
          className: "custom-cluster-icon",
          html: `
            <div class="flex items-center justify-center w-12 h-12 rounded-full border-2 font-mono text-xs font-bold shadow-2xl cursor-pointer ${
              hasAnyIncident
                ? `bg-rose-950/90 border-rose-500 text-rose-300 ${allowMotion ? "animate-pulse" : ""}`
                : "bg-slate-900/90 border-cyan-400 text-cyan-300"
            }">
              <span>${validCameras.length} CAMS</span>
            </div>
          `,
          iconSize: [48, 48],
          iconAnchor: [24, 24],
        });

        const clusterMarker = L.marker([clusterLat, clusterLng], { icon: clusterIcon });
        clusterMarker.on("click", () => {
          map.setView([clusterLat, clusterLng], 14, { animate: allowMotion });
        });
        markersGroup.addLayer(clusterMarker);
      } else {
        // Render Individual Camera Markers
        validCameras.forEach((cam) => {
          const lat = cam.lat!;
          const lng = cam.lng!;
          const tel = cameraTelemetry[cam.id];
          const status = cameraStatus[cam.id] || "idle";
          const hasIncident = (tel?.confirmed_accidents ?? 0) > 0;
          const isRunning = status === "running";

          // 1. Draw Field of View (FOV) cone if heading is set
          if (showFovCones && typeof cam.heading === "number") {
            const fovCoords = computeFovPoints(lat, lng, cam.heading);
            const conePolygon = L.polygon(fovCoords, {
              color: hasIncident ? "#f43f5e" : isRunning ? "#06b6d4" : "#64748b",
              weight: 1.5,
              opacity: 0.6,
              fillColor: hasIncident ? "#f43f5e" : isRunning ? "#06b6d4" : "#64748b",
              fillOpacity: hasIncident ? 0.25 : 0.12,
              dashArray: isRunning ? undefined : "3, 6",
            });
            fovGroup.addLayer(conePolygon);
          }

          // 2. Camera Marker Icon
          const pulseClass =
            hasIncident && allowMotion
              ? "animate-ping"
              : isRunning && allowMotion
              ? "animate-pulse"
              : "";

          const iconHtml = `
            <div class="relative flex items-center justify-center cursor-pointer group" style="width: 38px; height: 38px;">
              ${
                hasIncident && allowMotion
                  ? `<div class="absolute inset-0 rounded-xl rotate-45 bg-rose-500 opacity-75 ${pulseClass}"></div>`
                  : ""
              }
              <div class="relative w-9 h-9 flex items-center justify-center shadow-xl transition-transform duration-200 group-hover:scale-110 ${
                hasIncident
                  ? "rotate-45 rounded-lg border-2 bg-rose-950 border-rose-500 text-rose-300 shadow-[0_0_18px_rgba(244,63,94,0.6)]"
                  : isRunning
                  ? "rounded-full border-2 bg-slate-900 border-cyan-400 text-cyan-300 shadow-[0_0_12px_rgba(6,182,212,0.4)]"
                  : "rounded-full border-2 bg-slate-900 border-slate-700 text-slate-400"
              }">
                <div class="${hasIncident ? "-rotate-45" : ""}">
                  ${
                    hasIncident
                      ? `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"></polygon><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`
                      : `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"></path><circle cx="12" cy="13" r="3"></circle></svg>`
                  }
                </div>
              </div>
            </div>
          `;

          const cameraIcon = L.divIcon({
            className: "custom-cam-marker",
            html: iconHtml,
            iconSize: [38, 38],
            iconAnchor: [19, 19],
            popupAnchor: [0, -22],
          });

          const marker = L.marker([lat, lng], { icon: cameraIcon });
          marker.on("click", () => {
            setSelectedEntity({ type: "camera", data: cam });
          });

          // Popup Content
          const feedKind = resolveFeedKind(cam);
          const camAttr = resolveCameraAttribution(cam);
          const runningLabel =
            feedKind === "live_stream"
              ? "LIVE"
              : feedKind === "looping_clip"
              ? "LOOPING"
              : feedKind === "snapshot"
              ? "SNAPSHOT"
              : "RUNNING";
          const popupHtml = `
            <div class="font-sans text-xs bg-slate-950 text-slate-200 p-3 rounded-xl border border-slate-800 shadow-2xl min-w-[220px]">
              <div class="flex items-center justify-between border-b border-slate-800 pb-2 mb-2 gap-2">
                <span class="font-bold text-slate-100">${cam.name}</span>
                <span class="font-mono text-[10px] px-1.5 py-0.5 rounded ${
                  hasIncident
                    ? "bg-rose-950 text-rose-400 border border-rose-800 font-bold"
                    : isRunning
                    ? "bg-cyan-950 text-cyan-400 border border-cyan-800"
                    : "bg-slate-900 text-slate-400 border border-slate-700"
                }">${hasIncident ? "ALERT" : isRunning ? runningLabel : "IDLE"}</span>
              </div>
              <div class="space-y-1 font-mono text-[11px] text-slate-400 mb-3">
                <div>Type: <span class="text-amber-300">${FEED_KIND_LABELS[feedKind]}</span></div>
                ${!isRunning ? `<div class="text-slate-400">Idle - open to start analysis</div>` : ""}
                <div>Source: <span class="text-slate-300 max-w-[160px] inline-block truncate align-bottom">${cam.source}</span></div>
                <div>Coords: <span class="text-slate-300">${lat.toFixed(4)}, ${lng.toFixed(4)}</span></div>
                ${typeof cam.heading === "number" ? `<div>Heading: <span class="text-slate-300">${cam.heading}°</span></div>` : ""}
                ${tel ? `<div>FPS: <span class="text-emerald-400 font-bold">${tel.fps.toFixed(1)}</span></div>` : ""}
                ${hasIncident ? `<div class="text-rose-400 font-bold">Confirmed Accidents: ${tel?.confirmed_accidents}</div>` : ""}
                ${camAttr ? `<div class="text-[10px] text-slate-400 pt-1">${camAttr}</div>` : ""}
              </div>
              <button
                id="btn-open-focus-${cam.id}"
                class="w-full py-1.5 px-3 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 transition cursor-pointer shadow-md"
              >
                Open Focus View
              </button>
            </div>
          `;

          marker.bindPopup(popupHtml, {
            className: "custom-tactical-popup",
            closeButton: false,
          });

          marker.on("popupopen", () => {
            const btn = document.getElementById(`btn-open-focus-${cam.id}`);
            if (btn) {
              btn.onclick = () => {
                navigate(`/camera/${cam.id}`);
              };
            }
          });

          markersGroup.addLayer(marker);
        });
      }
    }

    // B. Render Historical & Recent Incident Markers
    if (showIncidents) {
      filteredIncidents.forEach((inc) => {
        // Map incident to camera coordinates
        const parentCam = cameras.find((c) => c.id === inc.camera_id);
        if (!parentCam || typeof parentCam.lat !== "number" || typeof parentCam.lng !== "number") {
          return;
        }

        // Slight jitter offset so multiple incidents on same camera do not completely overlap
        const jitterLat = parentCam.lat + (Math.sin(inc.zone_id * 12.3) * 0.0006);
        const jitterLng = parentCam.lng + (Math.cos(inc.zone_id * 8.7) * 0.0006);

        const isConfirmed = inc.verdict === "true_accident";

        const incIconHtml = `
          <div class="relative flex items-center justify-center cursor-pointer group" style="width: 30px; height: 30px;">
            <div class="w-7 h-7 flex items-center justify-center shadow-lg transition-transform group-hover:scale-125 ${
              isConfirmed
                ? "rounded-b-xl rounded-t-sm border-2 bg-emerald-950/95 border-emerald-500 text-emerald-300 shadow-[0_0_10px_rgba(16,185,129,0.5)]"
                : "rotate-45 rounded-md border-2 bg-rose-950/95 border-rose-500 text-rose-300 shadow-[0_0_10px_rgba(244,63,94,0.5)]"
            }">
              <div class="${isConfirmed ? "" : "-rotate-45"}">
                ${
                  isConfirmed
                    ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><path d="m9 12 2 2 4-4"></path></svg>`
                    : `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"></polygon><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg>`
                }
              </div>
            </div>
          </div>
        `;

        const incIcon = L.divIcon({
          className: "custom-inc-marker",
          html: incIconHtml,
          iconSize: [30, 30],
          iconAnchor: [15, 15],
          popupAnchor: [0, -16],
        });

        const incMarker = L.marker([jitterLat, jitterLng], { icon: incIcon });
        incMarker.on("click", () => {
          setSelectedEntity({ type: "incident", data: inc });
        });

        const incPopupHtml = `
          <div class="font-sans text-xs bg-slate-950 text-slate-200 p-3 rounded-xl border border-rose-900/60 shadow-2xl min-w-[200px]">
            <div class="flex items-center justify-between border-b border-slate-800 pb-1.5 mb-2">
              <span class="font-bold text-rose-300 flex items-center gap-1">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2"></polygon></svg>
                Incident Alert
              </span>
              <span class="font-mono text-[10px] text-slate-400">${new Date(inc.confirmed_at).toLocaleTimeString()}</span>
            </div>
            <div class="space-y-1 font-mono text-[11px] text-slate-400 mb-2.5">
              <div>Camera: <span class="text-slate-200">${parentCam.name}</span></div>
              <div>Confidence: <span class="text-rose-400 font-bold">${(inc.peak_conf * 100).toFixed(0)}%</span></div>
              <div>Origin: <span class="text-slate-300 capitalize">${inc.origin.replace("_", " ")}</span></div>
              ${inc.verdict ? `<div>Verdict: <span class="text-amber-300 uppercase">${inc.verdict.replace("_", " ")}</span></div>` : ""}
            </div>
            <button
              id="btn-inspect-inc-${inc.id}"
              class="w-full py-1.5 px-3 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs flex items-center justify-center gap-1 transition cursor-pointer"
            >
              Review Dossier
            </button>
          </div>
        `;

        incMarker.bindPopup(incPopupHtml, {
          className: "custom-tactical-popup",
          closeButton: false,
        });

        incMarker.on("popupopen", () => {
          const btn = document.getElementById(`btn-inspect-inc-${inc.id}`);
          if (btn) {
            btn.onclick = () => {
              navigate(`/incidents/${inc.id}`);
            };
          }
        });

        incGroup.addLayer(incMarker);
      });
    }

    // C. Render Incident Density Heatmap Layer
    if (showHeatmap && filteredIncidents.length > 0) {
      filteredIncidents.forEach((inc) => {
        const parentCam = cameras.find((c) => c.id === inc.camera_id);
        if (!parentCam || typeof parentCam.lat !== "number" || typeof parentCam.lng !== "number") return;

        const radiusMeters = 80 + inc.peak_conf * 120;
        const heatCircle = L.circle([parentCam.lat, parentCam.lng], {
          radius: radiusMeters,
          color: "#f43f5e",
          weight: 0,
          fillColor: "#f43f5e",
          fillOpacity: 0.18 + inc.peak_conf * 0.15,
        });
        heatGroup.addLayer(heatCircle);
      });
    }
  }, [
    cameras,
    filteredIncidents,
    showCameras,
    showIncidents,
    showFovCones,
    showHeatmap,
    cameraTelemetry,
    cameraStatus,
    allowMotion,
    zoomLevel,
    computeFovPoints,
    navigate,
  ]);

  // 4. Live Incident Easing / Pan: Pan to camera with active emergency if operator is not interacting
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map || isUserInteractingRef.current) return;

    // Find any camera with active confirmed accidents
    const activeIncidentCam = cameras.find((c) => {
      const tel = cameraTelemetry[c.id];
      return tel && tel.confirmed_accidents > 0 && typeof c.lat === "number" && typeof c.lng === "number";
    });

    if (activeIncidentCam && activeIncidentCam.id !== lastEasedCameraRef.current) {
      lastEasedCameraRef.current = activeIncidentCam.id;
      const target: [number, number] = [activeIncidentCam.lat!, activeIncidentCam.lng!];

      if (!allowMotion) {
        map.panTo(target);
      } else {
        map.flyTo(target, Math.max(map.getZoom(), 15), {
          duration: 1.2,
          easeLinearity: 0.25,
        });
      }
    }
  }, [cameras, cameraTelemetry, allowMotion]);

  // 5. Fit All Cameras Helper
  const handleFitBounds = useCallback(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    const validCoords: [number, number][] = cameras
      .filter((c) => typeof c.lat === "number" && typeof c.lng === "number")
      .map((c) => [c.lat!, c.lng!]);

    if (validCoords.length > 0) {
      const bounds = L.latLngBounds(validCoords);
      map.fitBounds(bounds, { padding: [60, 60], maxZoom: 16 });
    }
  }, [cameras]);

  return (
    <div className="space-y-4 max-w-7xl mx-auto">
      {/* Top Header & Tactical Toolbar */}
      <GlassCard variant="cyan" glow={true} className="p-4">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <MapPin className="w-5 h-5 text-cyan-400" />
              <h2 className={`text-sm sm:text-base font-extrabold font-display tracking-wider uppercase ${isLightTheme ? "text-slate-900" : "text-slate-100"}`}>
                TACTICAL GIS SURVEILLANCE RADAR
              </h2>
            </div>
            <p className={`text-[11px] font-mono mt-0.5 ${isLightTheme ? "text-slate-600" : "text-slate-400"}`}>
              Multi-camera geospatial telemetry, live incident beacons & historical density mapping.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Time Filter Pill (1h / 24h / 7d) */}
            <div className="flex items-center bg-slate-900/90 rounded-xl p-0.5 border border-slate-700/80 text-xs font-mono">
              <Clock className="w-3.5 h-3.5 text-slate-400 ml-2 mr-1" />
              {(["1h", "24h", "7d"] as TimeRangeFilter[]).map((tf) => (
                <button
                  key={tf}
                  onClick={() => setTimeFilter(tf)}
                  className={`px-2.5 py-1 rounded-lg transition uppercase font-semibold ${
                    timeFilter === tf
                      ? "bg-cyan-500 text-slate-950 font-bold shadow"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {tf}
                </button>
              ))}
            </div>

            {/* Layer Toggles */}
            <button
              onClick={() => setShowCameras(!showCameras)}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-mono font-semibold flex items-center gap-1.5 transition ${
                showCameras
                  ? "bg-cyan-950/80 text-cyan-300 border-cyan-500/60 shadow-[0_0_10px_rgba(6,182,212,0.25)]"
                  : "bg-slate-900/80 text-slate-400 border-slate-700 hover:text-white"
              }`}
              title="Toggle Camera Markers"
            >
              <span>Cams</span>
            </button>

            <button
              onClick={() => setShowIncidents(!showIncidents)}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-mono font-semibold flex items-center gap-1.5 transition ${
                showIncidents
                  ? "bg-amber-950/80 text-amber-300 border-amber-500/60 shadow-[0_0_10px_rgba(245,158,11,0.25)]"
                  : "bg-slate-900/80 text-slate-400 border-slate-700 hover:text-white"
              }`}
              title="Toggle Historical Incident Markers"
            >
              <span>Incidents</span>
            </button>

            <button
              onClick={() => setShowFovCones(!showFovCones)}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-mono font-semibold flex items-center gap-1.5 transition ${
                showFovCones
                  ? "bg-cyan-950/80 text-cyan-300 border-cyan-500/60 shadow-[0_0_10px_rgba(6,182,212,0.25)]"
                  : "bg-slate-900/80 text-slate-400 border-slate-700 hover:text-white"
              }`}
              title="Toggle Field of View heading cones"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>FOV</span>
            </button>

            <button
              onClick={() => setShowHeatmap(!showHeatmap)}
              className={`px-2.5 py-1.5 rounded-xl border text-xs font-mono font-semibold flex items-center gap-1.5 transition ${
                showHeatmap
                  ? "bg-rose-950/80 text-rose-300 border-rose-500/60 shadow-[0_0_10px_rgba(244,63,94,0.3)]"
                  : "bg-slate-900/80 text-slate-400 border-slate-700 hover:text-white"
              }`}
              title="Toggle incident spatial density heatmap"
            >
              <Flame className="w-3.5 h-3.5" />
              <span>Heatmap</span>
            </button>

            {/* Fit Bounds Button */}
            <button
              onClick={handleFitBounds}
              className="px-2.5 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 text-slate-300 border border-slate-700 text-xs font-mono flex items-center gap-1.5 transition"
              title="Fit map view to all cameras"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              <span>Fit Bounds</span>
            </button>

            {/* Import Live Road Cams Button */}
            <button
              onClick={() => setImportOpen(true)}
              className="px-2.5 py-1.5 rounded-xl bg-cyan-950/80 hover:bg-cyan-900 text-cyan-200 border border-cyan-500/60 text-xs font-mono font-semibold flex items-center gap-1.5 transition shadow-[0_0_10px_rgba(6,182,212,0.2)]"
              title="Import real public road CCTV feeds (TfL JamCams / Caltrans)"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>Import Road Cams</span>
            </button>

            <button
              onClick={openTileSettings}
              className="px-2.5 py-1.5 rounded-xl bg-slate-900/80 hover:bg-slate-800 text-slate-300 border border-slate-700 text-xs font-mono flex items-center gap-1.5 transition"
              aria-label={`Map tiles: ${MAP_PROVIDER_LABELS[activeProvider]}. Open tile settings`}
            >
              <Settings2 className="w-3.5 h-3.5" />
              <span>{MAP_PROVIDER_LABELS[activeProvider]}</span>
            </button>

            {/* Open Alert Drawer Button */}
            <button
              onClick={() => setAlertDrawerOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-rose-600/90 hover:bg-rose-500 text-white font-bold text-xs flex items-center gap-1.5 shadow-lg transition"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span>Review Alerts</span>
            </button>
          </div>
        </div>
      </GlassCard>

      {fallbackNotice && (
        <div role="status" className="p-3 bg-amber-950/80 border border-amber-600 text-amber-200 text-xs rounded-xl flex items-center justify-between shadow-lg font-mono">
          <div className="flex items-center gap-2">
            <WifiOff className="w-4 h-4 text-amber-400" />
            <span>
              <strong>{MAP_PROVIDER_LABELS[fallbackNotice.failed]} failed.</strong>{" "}
              Now using {MAP_PROVIDER_LABELS[fallbackNotice.active]}.
            </span>
          </div>
          <button
            onClick={() => setFallbackNotice(null)}
            className="text-[11px] underline hover:text-white"
            aria-label="Dismiss map provider fallback notice"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Main Map Stage */}
      <div className="relative w-full h-[620px] rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 shadow-2xl">
        {/* Fallback Tactical Grid Pattern for Offline and Low Effects */}
        <div className="absolute inset-0 bg-grid-pattern opacity-25 pointer-events-none z-0" />

        {/* Map Container */}
        <div
          ref={mapContainerRef}
          className="w-full h-full relative z-10"
          style={{
            backgroundColor: "#0b1120",
            backgroundImage:
              activeProvider === "grid"
                ? "linear-gradient(rgba(34, 211, 238, 0.18) 1px, transparent 1px), linear-gradient(90deg, rgba(34, 211, 238, 0.18) 1px, transparent 1px)"
                : undefined,
            backgroundSize: activeProvider === "grid" ? "40px 40px" : undefined,
          }}
        />

        {activeProvider === "grid" && (
          <div className="absolute bottom-4 left-4 z-20 rounded-lg border border-cyan-800 bg-slate-950/90 px-3 py-2 text-[10px] font-mono text-cyan-200">
            OFFLINE GRID · NO TILE NETWORK REQUESTS
          </div>
        )}

        {/* Floating Map Legend Overlay */}
        <div className="absolute top-4 left-4 z-20 pointer-events-auto bg-slate-950/90 border border-slate-800 p-3 rounded-xl shadow-2xl space-y-2 text-xs font-mono max-w-xs">
          <div className="font-bold text-slate-200 uppercase tracking-wider text-[11px] flex items-center gap-1.5">
            <Radio className="w-3.5 h-3.5 text-cyan-400" />
            <span>GIS Symbology Legend</span>
          </div>
          <div className="space-y-1.5 text-[11px] text-slate-300">
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-full border border-cyan-400 bg-cyan-950 flex items-center justify-center text-[8px] text-cyan-300 font-bold">○</span>
              <span>CCTV Node ({cameras.length})</span>
            </div>
            <div className="flex items-center gap-2">
              <span className={`w-3 h-3 rotate-45 border border-rose-500 bg-rose-950 flex items-center justify-center text-[8px] text-rose-300 font-bold ${allowMotion ? "animate-pulse" : ""}`}>◆</span>
              <span>Live Accident Alert</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="w-3 h-3 rounded-b-md border border-emerald-500 bg-emerald-950 flex items-center justify-center text-[8px] text-emerald-300 font-bold">🛡</span>
              <span>Confirmed Incident ({filteredIncidents.length})</span>
            </div>
          </div>
        </div>

        {/* Floating Slide-In Inspection Card */}
        {selectedEntity && (
          <div className="absolute bottom-4 left-4 z-30 pointer-events-auto bg-slate-950/95 border border-cyan-500/40 p-3.5 rounded-2xl shadow-2xl max-w-sm w-full animate-fade-in font-mono text-xs">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
              <div className="flex items-center gap-2">
                <span className="p-1 rounded-md bg-cyan-950 border border-cyan-700 text-cyan-300 text-[10px] font-bold uppercase">
                  {selectedEntity.type === "camera" ? "Camera Node" : "Incident Alert"}
                </span>
                <span className="font-bold text-slate-100">
                  {selectedEntity.type === "camera" ? selectedEntity.data.name : selectedEntity.data.id}
                </span>
              </div>
              <button
                onClick={() => setSelectedEntity(null)}
                className="p-1 text-slate-400 hover:text-white"
                title="Close inspect panel"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedEntity.type === "camera" ? (
              <div className="space-y-2 text-[11px] text-slate-400">
                <div className="flex items-center justify-between gap-2">
                  <FeedKindBadge feedKind={resolveFeedKind(selectedEntity.data)} />
                  {cameraStatus[selectedEntity.data.id] !== "running" && (
                    <span className="text-[10px] text-slate-400">
                      Idle - open to start analysis
                    </span>
                  )}
                </div>
                {typeof selectedEntity.data.settings_profile?.snapshot_url === "string" && (
                  <img
                    src={selectedEntity.data.settings_profile.snapshot_url}
                    alt={`${selectedEntity.data.name} road snapshot`}
                    className="w-full h-32 object-cover rounded-lg border border-slate-800 bg-slate-900"
                  />
                )}
                <div className="flex justify-between gap-2">
                  <span className="shrink-0">Source:</span>
                  <span className="text-slate-200 truncate" title={selectedEntity.data.source}>
                    {selectedEntity.data.source}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Coords:</span>
                  <span className="text-slate-200">{selectedEntity.data.lat?.toFixed(4)}, {selectedEntity.data.lng?.toFixed(4)}</span>
                </div>
                {(selectedEntity.data.settings_profile?.provider === "tfl_jamcams" ||
                  String(selectedEntity.data.id || "").startsWith("tfl_")) && (
                  <div className="text-[10px] text-slate-400 pt-1">
                    Powered by TfL Open Data (
                    <a
                      href="https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service"
                      target="_blank"
                      rel="noreferrer"
                      className="text-cyan-400 underline hover:text-cyan-300"
                    >
                      Terms
                    </a>
                    )
                  </div>
                )}
                {(selectedEntity.data.settings_profile?.provider === "caltrans" ||
                  String(selectedEntity.data.id || "").startsWith("caltrans_")) && (
                  <div className="text-[10px] text-slate-400 pt-1">
                    Data provided by Caltrans CWWP2 (
                    <a
                      href="https://cwwp2.dot.ca.gov/documentation/cctv/cctv.htm"
                      target="_blank"
                      rel="noreferrer"
                      className="text-cyan-400 underline hover:text-cyan-300"
                    >
                      Terms
                    </a>
                    )
                  </div>
                )}
                <button
                  onClick={() => navigate(`/camera/${selectedEntity.data.id}`)}
                  className="w-full mt-2 py-1.5 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-slate-950 font-bold font-sans text-xs transition shadow-md"
                >
                  Open Focus View
                </button>
              </div>
            ) : (
              <div className="space-y-2 text-[11px] text-slate-400">
                <div className="flex justify-between">
                  <span>Camera:</span>
                  <span className="text-slate-200 font-bold uppercase">{selectedEntity.data.camera_id}</span>
                </div>
                <div className="flex justify-between">
                  <span>Zone:</span>
                  <span className="text-slate-200 font-bold">#{selectedEntity.data.zone_id}</span>
                </div>
                <div className="flex justify-between">
                  <span>Peak Confidence:</span>
                  <span className="text-rose-400 font-bold">{(selectedEntity.data.peak_conf * 100).toFixed(0)}%</span>
                </div>
                <button
                  onClick={() => navigate(`/incidents/${selectedEntity.data.id}`)}
                  className="w-full mt-2 py-1.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold font-sans text-xs transition shadow-md"
                >
                  Review Incident Dossier
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {settingsOpen && (
        <div
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/70 p-4"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSettingsOpen(false);
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="map-tile-settings-title"
            className="w-full max-w-xl rounded-2xl border border-slate-700 bg-slate-950 p-5 text-slate-100 shadow-2xl"
          >
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 id="map-tile-settings-title" className="text-sm font-bold uppercase tracking-wider">
                  Map tile settings
                </h3>
                <p className="mt-1 text-xs text-slate-400">
                  Current provider: {MAP_PROVIDER_LABELS[activeProvider]}
                </p>
              </div>
              <button
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
                aria-label="Close map tile settings"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <label htmlFor="map-provider" className="mb-1 block text-xs font-semibold text-slate-300">
              Tile provider
            </label>
            <select
              id="map-provider"
              value={draftProvider}
              onChange={(event) => setDraftProvider(event.target.value as MapProvider)}
              className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm"
            >
              <option value="osm">OpenStreetMap</option>
              <option value="carto" disabled={!isAvailableProvider("carto")}>
                Dark (CARTO) — experimental, requires a key
              </option>
              <option value="mapbox" disabled={!isAvailableProvider("mapbox")}>
                Mapbox — experimental, requires a key
              </option>
              <option value="maptiler" disabled={!isAvailableProvider("maptiler")}>
                MapTiler — experimental, requires a key
              </option>
              <option value="custom">Custom HTTPS tile URL</option>
              <option value="grid">Offline grid</option>
            </select>

            {draftProvider === "custom" && (
              <div className="mt-4 space-y-3">
                <div>
                  <label htmlFor="custom-tile-url" className="mb-1 block text-xs font-semibold text-slate-300">
                    HTTPS tile URL template
                  </label>
                  <input
                    id="custom-tile-url"
                    type="password"
                    autoComplete="new-password"
                    value={draftTileUrl}
                    onChange={(event) => setDraftTileUrl(event.target.value)}
                    placeholder="https://tiles.example.com/{z}/{x}/{y}.png?token=..."
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 font-mono text-xs"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Must use HTTPS and include {"{z}"}, {"{x}"}, and {"{y}"}.
                  </p>
                </div>
                <div>
                  <label htmlFor="custom-tile-attribution" className="mb-1 block text-xs font-semibold text-slate-300">
                    Attribution text
                  </label>
                  <input
                    id="custom-tile-attribution"
                    type="text"
                    value={draftAttribution}
                    onChange={(event) => setDraftAttribution(event.target.value)}
                    placeholder="© Your tile provider"
                    className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs"
                  />
                </div>
                <p className="text-[11px] text-amber-200">
                  A token typed here is stored in this browser session. Select “Remember on this device” to store it permanently in local storage.
                </p>
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <input
                    type="checkbox"
                    checked={rememberCustomOnDevice}
                    onChange={(event) => setRememberCustomOnDevice(event.target.checked)}
                  />
                  Remember on this device
                </label>
              </div>
            )}

            {settingsError && (
              <p role="alert" className="mt-3 text-xs text-rose-300">
                {settingsError}
              </p>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setSettingsOpen(false)}
                className="rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-300 hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                onClick={applyTileSettings}
                className="rounded-lg bg-cyan-500 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-400"
              >
                Apply provider
              </button>
            </div>
          </section>
        </div>
      )}
      <PublicCameraImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onImported={async (imported) => {
          await loadData();
          const map = mapInstanceRef.current;
          const coords = imported
            .filter((c) => typeof c.lat === "number" && typeof c.lng === "number")
            .map((c) => [c.lat!, c.lng!] as [number, number]);
          if (map && coords.length > 0) {
            map.fitBounds(L.latLngBounds(coords), { padding: [60, 60], maxZoom: 15 });
          }
        }}
      />
      {cameras.some((c) => resolveCameraAttribution(c)) && (
        <footer className="text-[11px] font-mono text-slate-400 px-1 flex flex-wrap items-center justify-between gap-2">
          <span>
            {Array.from(
              new Set(
                cameras
                  .map((c) => resolveCameraAttribution(c))
                  .filter((a): a is string => Boolean(a))
              )
            ).join(" • ")}
          </span>
          <span>Idle - open to start analysis • Max 4 concurrent sessions</span>
        </footer>
      )}
    </div>
  );
};
export default MapView;
