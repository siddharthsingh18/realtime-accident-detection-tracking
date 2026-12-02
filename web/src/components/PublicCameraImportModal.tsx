import React, { useState } from "react";
import { Globe, X, Loader2, Radio } from "lucide-react";
import { api } from "../api/client";
import { CameraItem } from "../api/types";
import { Button } from "./ui";

interface PublicCameraImportModalProps {
  open: boolean;
  onClose: () => void;
  onImported: (cameras: CameraItem[]) => void;
}

export const PublicCameraImportModal: React.FC<PublicCameraImportModalProps> = ({
  open,
  onClose,
  onImported,
}) => {
  const [provider, setProvider] = useState<"tfl_jamcams" | "caltrans">("tfl_jamcams");
  const [district, setDistrict] = useState<number>(7);
  const [search, setSearch] = useState<string>("");
  const [limit, setLimit] = useState<number>(10);
  const [mode, setMode] = useState<"video" | "snapshot">("video");
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.importPublicCameras({
        provider,
        district: provider === "caltrans" ? district : undefined,
        search: search.trim() || undefined,
        limit,
        mode,
      });
      if (res.imported_count === 0) {
        setError("No active cameras matched that filter. Try clearing the road search.");
      } else {
        onImported(res.cameras);
        onClose();
      }
    } catch (err: any) {
      setError(err?.message || "Failed to import public road cameras.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[1050] flex items-center justify-center bg-black/75 p-4"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-public-cams-title"
        className="w-full max-w-lg rounded-2xl border border-slate-700 bg-slate-950 p-5 text-slate-100 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Globe className="w-4 h-4 text-cyan-400" />
            <h3 id="import-public-cams-title" className="text-sm font-extrabold font-display uppercase tracking-wider">
              Import Live Public Road CCTVs
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            aria-label="Close public camera importer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div className="space-y-1.5">
            <label className="block font-mono text-[11px] text-slate-300 uppercase">
              Public Traffic Authority Feed
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setProvider("tfl_jamcams")}
                className={`p-2.5 rounded-xl border text-left transition ${
                  provider === "tfl_jamcams"
                    ? "bg-cyan-950/60 border-cyan-500 text-cyan-200"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700"
                }`}
              >
                <div className="font-bold">TfL JamCams (London, UK)</div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  ~800 active street cams • Live MP4 & GPS
                </div>
              </button>
              <button
                type="button"
                onClick={() => setProvider("caltrans")}
                className={`p-2.5 rounded-xl border text-left transition ${
                  provider === "caltrans"
                    ? "bg-cyan-950/60 border-cyan-500 text-cyan-200"
                    : "bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-700"
                }`}
              >
                <div className="font-bold">Caltrans CWWP2 (California)</div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  State highway cams • HLS .m3u8 & GPS
                </div>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="public-cam-search" className="block font-mono text-[11px] text-slate-300">
                Road / Junction Filter (optional)
              </label>
              <input
                id="public-cam-search"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={provider === "tfl_jamcams" ? "e.g. Piccadilly, A406, M25" : "e.g. I-5, US-101"}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="public-cam-limit" className="block font-mono text-[11px] text-slate-300">
                Cameras to Import (1–50)
              </label>
              <input
                id="public-cam-limit"
                type="number"
                min={1}
                max={50}
                value={limit}
                onChange={(e) => setLimit(Math.max(1, Math.min(50, Number(e.target.value) || 10)))}
                className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {provider === "caltrans" && (
              <div className="space-y-1">
                <label htmlFor="public-cam-district" className="block font-mono text-[11px] text-slate-300">
                  Caltrans District (1–12)
                </label>
                <input
                  id="public-cam-district"
                  type="number"
                  min={1}
                  max={12}
                  value={district}
                  onChange={(e) => setDistrict(Math.max(1, Math.min(12, Number(e.target.value) || 7)))}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-100 focus:outline-none focus:border-cyan-500"
                />
              </div>
            )}

            <div className="space-y-1">
              <label className="block font-mono text-[11px] text-slate-300">
                Stream Preference
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMode("video")}
                  className={`flex-1 py-2 px-3 rounded-xl border font-semibold transition ${
                    mode === "video"
                      ? "bg-cyan-950/70 border-cyan-500 text-cyan-200"
                      : "bg-slate-900 border-slate-800 text-slate-400"
                  }`}
                >
                  Live Video
                </button>
                <button
                  type="button"
                  onClick={() => setMode("snapshot")}
                  className={`flex-1 py-2 px-3 rounded-xl border font-semibold transition ${
                    mode === "snapshot"
                      ? "bg-cyan-950/70 border-cyan-500 text-cyan-200"
                      : "bg-slate-900 border-slate-800 text-slate-400"
                  }`}
                >
                  JPEG Snapshot
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-950/80 border border-rose-700 text-rose-200 font-mono text-[11px]">
              {error}
            </div>
          )}

          <div className="p-2.5 rounded-xl bg-slate-900/80 border border-slate-800 text-[10px] text-slate-400 space-y-1 font-mono">
            <div>
              {provider === "tfl_jamcams" ? (
                <>
                  Powered by TfL Open Data •{" "}
                  <a
                    href="https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service"
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-400 underline hover:text-cyan-300"
                  >
                    TfL Transport Data Terms
                  </a>
                </>
              ) : (
                <>
                  Data provided by Caltrans CWWP2 •{" "}
                  <a
                    href="https://cwwp2.dot.ca.gov/documentation/cctv/cctv.htm"
                    target="_blank"
                    rel="noreferrer"
                    className="text-cyan-400 underline hover:text-cyan-300"
                  >
                    Caltrans CCTV Terms &amp; Docs
                  </a>
                </>
              )}
            </div>
            <div>Snapshots are polled at or above provider refresh intervals (60s default for DOT feeds).</div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={submitting}>
              {submitting ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Fetching Feeds...</span>
                </>
              ) : (
                <>
                  <Radio className="w-3.5 h-3.5" />
                  <span>Import to Map</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
};
