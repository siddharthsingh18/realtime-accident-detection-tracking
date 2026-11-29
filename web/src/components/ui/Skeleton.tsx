import React from "react";

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: "text" | "rectangular" | "circular";
  width?: string | number;
  height?: string | number;
}

export const Skeleton: React.FC<SkeletonProps> = ({
  variant = "rectangular",
  width,
  height,
  className = "",
  style,
  ...props
}) => {
  const variantClasses = {
    text: "h-4 w-full rounded-md",
    rectangular: "w-full rounded-xl",
    circular: "rounded-full",
  }[variant];

  return (
    <div
      aria-hidden="true"
      className={`animate-pulse bg-slate-800/60 dark:bg-slate-900/80 border border-slate-700/30 ${variantClasses} ${className}`}
      style={{
        width: typeof width === "number" ? `${width}px` : width,
        height: typeof height === "number" ? `${height}px` : height,
        ...style,
      }}
      {...props}
    />
  );
};

export const SkeletonVideo: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div
    role="status"
    aria-label="Loading video stream..."
    className={`relative aspect-video w-full rounded-2xl overflow-hidden bg-slate-900/90 border border-slate-800 flex items-center justify-center animate-pulse ${className}`}
  >
    {/* Corner HUD brackets */}
    <div className="absolute top-3 left-3 w-3 h-3 border-t-2 border-l-2 border-cyan-500/40" />
    <div className="absolute top-3 right-3 w-3 h-3 border-t-2 border-r-2 border-cyan-500/40" />
    <div className="absolute bottom-3 left-3 w-3 h-3 border-b-2 border-l-2 border-cyan-500/40" />
    <div className="absolute bottom-3 right-3 w-3 h-3 border-b-2 border-r-2 border-cyan-500/40" />

    <div className="flex flex-col items-center gap-2">
      <div className="w-10 h-10 rounded-full border-2 border-dashed border-cyan-500/40 animate-spin" />
      <span className="text-[10px] font-mono uppercase tracking-widest text-slate-500">
        Acquiring Stream Feed
      </span>
    </div>
  </div>
);

export const SkeletonCard: React.FC<{ className?: string; lines?: number }> = ({
  className = "",
  lines = 3,
}) => (
  <div
    role="status"
    aria-label="Loading content..."
    className={`p-5 rounded-2xl bg-surface/60 dark:bg-slate-900/70 border border-[var(--border-subtle)] space-y-3.5 animate-pulse ${className}`}
  >
    <div className="flex items-center justify-between">
      <Skeleton variant="text" width="40%" height={16} />
      <Skeleton variant="rectangular" width={60} height={20} className="rounded-full" />
    </div>
    <div className="space-y-2 pt-1">
      {Array.from({ length: lines }).map((_, i) => (
        <Skeleton
          key={i}
          variant="text"
          width={i === lines - 1 ? "65%" : "100%"}
          height={12}
        />
      ))}
    </div>
  </div>
);

export const SkeletonRow: React.FC<{ className?: string }> = ({ className = "" }) => (
  <div
    role="status"
    aria-label="Loading table record..."
    className={`flex items-center justify-between p-3.5 rounded-xl bg-surface/40 dark:bg-slate-900/50 border border-[var(--border-subtle)] gap-4 animate-pulse ${className}`}
  >
    <div className="flex items-center gap-3 flex-1 min-w-0">
      <Skeleton variant="circular" width={28} height={28} />
      <div className="space-y-1.5 flex-1 max-w-xs">
        <Skeleton variant="text" width="80%" height={12} />
        <Skeleton variant="text" width="50%" height={10} />
      </div>
    </div>
    <Skeleton variant="rectangular" width={70} height={20} className="rounded-full shrink-0" />
    <Skeleton variant="rectangular" width={50} height={24} className="rounded-lg shrink-0" />
  </div>
);
