import type { TileLayerOptions } from "leaflet";

export type MapProvider = "carto" | "osm" | "mapbox" | "maptiler" | "custom" | "grid";

/**
 * Map Tile & GIS Configuration
 *
 * The default configuration uses OpenStreetMap tiles. CARTO, Mapbox, and
 * MapTiler are optional providers and require their own valid provider keys.
 *
 * If you wish to use a commercial provider (Mapbox, MapTiler) or your own tile proxy:
 * - CARTO: set VITE_CARTO_API_KEY in web/.env
 * - Mapbox: set VITE_MAPBOX_ACCESS_TOKEN in web/.env
 * - MapTiler: set VITE_MAPTILER_API_KEY in web/.env
 * - Custom URL: set VITE_MAP_TILE_URL in web/.env or via the in-app GIS settings
 */

export interface TileProviderOption {
  id: string;
  name: string;
  url: string;
  attribution: string;
  requiresKey: boolean;
  subdomains?: string;
  maxZoom?: number;
}

export const MAP_PROVIDERS: Record<string, TileProviderOption> = {
  carto_dark: {
    id: "carto_dark",
    name: "Dark Matter (CartoDB)",
    url: "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a>',
    requiresKey: false,
    subdomains: "abcd",
    maxZoom: 19,
  },
  osm_standard: {
    id: "osm_standard",
    name: "OpenStreetMap (Standard)",
    url: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    requiresKey: false,
    subdomains: "abc",
    maxZoom: 19,
  },
  carto_light: {
    id: "carto_light",
    name: "Positron Light (CartoDB)",
    url: "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png",
    attribution:
      '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a>',
    requiresKey: false,
    subdomains: "abcd",
    maxZoom: 19,
  },
};

export function resolveDefaultTileUrl(): { url: string; attribution: string; providerId: string } {
  // 1. Check runtime localStorage override
  try {
    const customUrl = localStorage.getItem("gis_custom_tile_url");
    if (customUrl) {
      return {
        url: customUrl,
        attribution: "Custom Tile Provider",
        providerId: "custom",
      };
    }
    const chosenProvider = localStorage.getItem("gis_chosen_provider");
    if (chosenProvider && MAP_PROVIDERS[chosenProvider]) {
      return {
        url: MAP_PROVIDERS[chosenProvider].url,
        attribution: MAP_PROVIDERS[chosenProvider].attribution,
        providerId: chosenProvider,
      };
    }
  } catch {
    // Ignore localStorage access restrictions
  }

  // 2. Check environment variable overrides
  if (import.meta.env.VITE_MAP_TILE_URL) {
    return {
      url: import.meta.env.VITE_MAP_TILE_URL,
      attribution: "Custom Map Provider",
      providerId: "custom",
    };
  }

  const resolvedMapboxToken =
    import.meta.env.VITE_MAPBOX_ACCESS_TOKEN || import.meta.env.VITE_MAPBOX_TOKEN;
  if (resolvedMapboxToken) {
    return {
      url: `https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/512/{z}/{x}/{y}?access_token=${encodeURIComponent(resolvedMapboxToken)}`,
      attribution:
        '&copy; <a href="https://www.mapbox.com/">Mapbox</a> &copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a>',
      providerId: "mapbox",
    };
  }

  const resolvedMapTilerKey =
    import.meta.env.VITE_MAPTILER_API_KEY || import.meta.env.VITE_MAPTILER_KEY;
  if (resolvedMapTilerKey) {
    return {
      url: `https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=${encodeURIComponent(resolvedMapTilerKey)}`,
      attribution:
        '&copy; <a href="https://www.maptiler.com/">MapTiler</a> &copy; <a href="https://www.openstreetmap.org/">OpenStreetMap</a>',
      providerId: "maptiler",
    };
  }

  // 3. The fallback resolver is only used for legacy consumers; prefer OSM.
  return {
    url: MAP_PROVIDERS.osm_standard.url,
    attribution: MAP_PROVIDERS.osm_standard.attribution,
    providerId: "osm_standard",
  };
}

const resolved = resolveDefaultTileUrl();

export const MAP_CONFIG = {
  tileUrl: resolved.url,
  fallbackTileUrl: MAP_PROVIDERS.osm_standard.url,
  attribution: resolved.attribution,
  defaultCenter: [28.6139, 77.209] as [number, number],
  defaultZoom: 14,
  minZoom: 3,
};

export const TILE_FAILURE_THRESHOLD = 3;

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors';
const CARTO_ATTRIBUTION =
  `${OSM_ATTRIBUTION} &copy; <a href="https://carto.com/attributions" target="_blank" rel="noreferrer">CARTO</a>`;
const MAPTILER_ATTRIBUTION =
  `${OSM_ATTRIBUTION} &copy; <a href="https://www.maptiler.com/copyright/" target="_blank" rel="noreferrer">MapTiler</a>`;
const MAPBOX_ATTRIBUTION =
  `${OSM_ATTRIBUTION} &copy; <a href="https://www.mapbox.com/about/maps/" target="_blank" rel="noreferrer">Mapbox</a>`;

const SESSION_PROVIDER_KEY = "map.provider";
const SESSION_CUSTOM_URL_KEY = "map.customTileUrl";
const SESSION_CUSTOM_ATTRIBUTION_KEY = "map.customAttribution";
const DEVICE_CUSTOM_URL_KEY = "map.customTileUrl.device";
const DEVICE_CUSTOM_ATTRIBUTION_KEY = "map.customAttribution.device";

type TileProviderConfig = {
  url: string;
  attribution: string;
  options: TileLayerOptions;
};

export type MapSettings = {
  provider: MapProvider;
  customTileUrl: string;
  customAttribution: string;
};

const env = import.meta.env;
const cartoKey = env.VITE_CARTO_API_KEY?.trim();
const mapboxToken = env.VITE_MAPBOX_ACCESS_TOKEN?.trim();
const maptilerKey = env.VITE_MAPTILER_API_KEY?.trim();
const envTileUrl = env.VITE_MAP_TILE_URL?.trim() ?? "";

export function validateTileUrl(value: string): { valid: boolean; error?: string; url?: string } {
  const url = value.trim();
  if (!url) return { valid: false, error: "Enter an HTTPS tile URL." };
  if (!["https://"].some((prefix) => url.toLowerCase().startsWith(prefix))) {
    return { valid: false, error: "Tile URLs must use HTTPS." };
  }
  if (!["{z}", "{x}", "{y}"].every((placeholder) => url.includes(placeholder))) {
    return { valid: false, error: "Tile URLs must include {z}, {x}, and {y}." };
  }

  try {
    const parsed = new URL(url.replace(/\{[zxysr]\}/g, "1"));
    if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) {
      return { valid: false, error: "Enter a valid HTTPS tile URL without embedded credentials." };
    }
  } catch {
    return { valid: false, error: "Enter a valid HTTPS tile URL." };
  }
  return { valid: true, url };
}

export function escapeAttributionText(value: string): string {
  return value.replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[char];
  });
}

export function getTileProviderConfig(
  provider: MapProvider,
  customTileUrl = "",
  customAttribution = ""
): TileProviderConfig | null {
  switch (provider) {
    case "carto":
      if (!cartoKey) return null;
      return {
        url: `https://basemaps.cartocdn.com/rastertiles/dark_all/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cartoKey)}`,
        attribution: CARTO_ATTRIBUTION,
        options: { tileSize: 256, maxNativeZoom: 20, maxZoom: 20, detectRetina: true },
      };
    case "osm":
      return {
        url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
        attribution: OSM_ATTRIBUTION,
        options: { tileSize: 256, maxNativeZoom: 19, maxZoom: 19 },
      };
    case "mapbox":
      if (!mapboxToken) return null;
      return {
        url: `https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/512/{z}/{x}/{y}?access_token=${encodeURIComponent(mapboxToken)}`,
        attribution: MAPBOX_ATTRIBUTION,
        options: { tileSize: 512, zoomOffset: -1, maxNativeZoom: 22, maxZoom: 22 },
      };
    case "maptiler":
      if (!maptilerKey) return null;
      return {
        url: `https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}.png?key=${encodeURIComponent(maptilerKey)}`,
        attribution: MAPTILER_ATTRIBUTION,
        options: { tileSize: 256, maxNativeZoom: 22, maxZoom: 22 },
      };
    case "custom": {
      const validated = validateTileUrl(customTileUrl);
      if (!validated.valid || !validated.url) return null;
      return {
        url: validated.url,
        attribution: escapeAttributionText(customAttribution.trim() || "Custom tile provider"),
        options: {
          tileSize: 256,
          maxNativeZoom: 19,
          maxZoom: 19,
          subdomains: "abc",
          detectRetina: validated.url.includes("{r}"),
        },
      };
    }
    case "grid":
      return null;
  }
}

export function getSavedMapSettings(): MapSettings {
  if (typeof window === "undefined") {
    return { provider: "osm", customTileUrl: "", customAttribution: "" };
  }

  const customTileUrl =
    window.sessionStorage.getItem(SESSION_CUSTOM_URL_KEY) ??
    window.localStorage.getItem(DEVICE_CUSTOM_URL_KEY) ??
    (validateTileUrl(envTileUrl).valid ? envTileUrl : "");
  const customAttribution =
    window.sessionStorage.getItem(SESSION_CUSTOM_ATTRIBUTION_KEY) ??
    window.localStorage.getItem(DEVICE_CUSTOM_ATTRIBUTION_KEY) ??
    "";
  const savedProvider = window.sessionStorage.getItem(SESSION_PROVIDER_KEY) as MapProvider | null;
  const defaultProvider = validateTileUrl(envTileUrl).valid ? "custom" : "osm";
  const provider =
    savedProvider && isAvailableProvider(savedProvider, customTileUrl)
      ? savedProvider
      : defaultProvider;

  return { provider, customTileUrl, customAttribution };
}

export function saveMapSettings(settings: MapSettings, rememberOnDevice: boolean): void {
  window.sessionStorage.setItem(SESSION_PROVIDER_KEY, settings.provider);
  if (settings.customTileUrl) {
    window.sessionStorage.setItem(SESSION_CUSTOM_URL_KEY, settings.customTileUrl);
  } else {
    window.sessionStorage.removeItem(SESSION_CUSTOM_URL_KEY);
  }
  if (settings.customAttribution) {
    window.sessionStorage.setItem(SESSION_CUSTOM_ATTRIBUTION_KEY, settings.customAttribution);
  } else {
    window.sessionStorage.removeItem(SESSION_CUSTOM_ATTRIBUTION_KEY);
  }

  if (rememberOnDevice && settings.customTileUrl) {
    window.localStorage.setItem(DEVICE_CUSTOM_URL_KEY, settings.customTileUrl);
    window.localStorage.setItem(DEVICE_CUSTOM_ATTRIBUTION_KEY, settings.customAttribution);
  } else {
    window.localStorage.removeItem(DEVICE_CUSTOM_URL_KEY);
    window.localStorage.removeItem(DEVICE_CUSTOM_ATTRIBUTION_KEY);
  }
}

export function saveProviderForSession(provider: MapProvider): void {
  window.sessionStorage.setItem(SESSION_PROVIDER_KEY, provider);
}

export function isAvailableProvider(provider: MapProvider, customTileUrl = envTileUrl): boolean {
  return (
    provider === "osm" ||
    provider === "grid" ||
    (provider === "custom" && validateTileUrl(customTileUrl).valid) ||
    getTileProviderConfig(provider, customTileUrl) !== null
  );
}

export const MAP_PROVIDER_LABELS: Record<MapProvider, string> = {
  carto: "Dark (CARTO)",
  osm: "OpenStreetMap",
  mapbox: "Mapbox",
  maptiler: "MapTiler",
  custom: "Custom HTTPS tiles",
  grid: "Offline grid",
};

export class TileFallbackController {
  private provider: MapProvider;
  private consecutiveFailures = 0;

  constructor(provider: MapProvider) {
    this.provider = provider;
  }

  get currentProvider(): MapProvider {
    return this.provider;
  }

  selectManually(provider: MapProvider): void {
    this.provider = provider;
    this.consecutiveFailures = 0;
  }

  recordSuccess(provider: MapProvider): void {
    if (provider === this.provider) this.consecutiveFailures = 0;
  }

  recordFailure(provider: MapProvider): MapProvider | null {
    if (provider !== this.provider || provider === "grid") return null;
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures < TILE_FAILURE_THRESHOLD) return null;

    this.consecutiveFailures = 0;
    this.provider = this.provider === "osm" ? "grid" : "osm";
    return this.provider;
  }
}
