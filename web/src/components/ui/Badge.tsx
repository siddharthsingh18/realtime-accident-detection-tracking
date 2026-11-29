import React from "react";

export type BadgeVariant = "critical" | "warning" | "success" | "info" | "neutral" | "lab";
export type BadgeSize = "sm" | "md";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
  pulse?: boolean;
  children: React.ReactNode;
}

export const Badge: React.FC<BadgeProps> = ({
  variant = "neutral",
  size = "md",
  dot = false,
  pulse = false,
  children,
  className = "",
  ...props
}) => {
  const sizeClasses = size === "sm" ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-[11px]";

  const variantStyles = {
    critical: {
      wrap: "bg-rose-950/60 dark:bg-rose-950/80 text-rose-300 dark:text-rose-200 border-rose-500/50 shadow-[0_0_10px_rgba(239,68,68,0.25)]",
      dot: "bg-rose-500",
    },
    warning: {
      wrap: "bg-amber-950/60 dark:bg-amber-950/80 text-amber-300 dark:text-amber-200 border-amber-500/50 shadow-[0_0_10px_rgba(245,158,11,0.2)]",
      dot: "bg-amber-400",
    },
    success: {
      wrap: "bg-emerald-950/60 dark:bg-emerald-950/80 text-emerald-300 dark:text-emerald-200 border-emerald-500/50 shadow-[0_0_10px_rgba(16,185,129,0.2)]",
      dot: "bg-emerald-400",
    },
    info: {
      wrap: "bg-cyan-950/60 dark:bg-cyan-950/80 text-cyan-300 dark:text-cyan-200 border-cyan-500/40 shadow-[0_0_10px_rgba(0,240,255,0.2)]",
      dot: "bg-cyan-400",
    },
    neutral: {
      wrap: "bg-slate-800/80 dark:bg-slate-900 text-slate-300 border-slate-700/80",
      dot: "bg-slate-400",
    },
    lab: {
      wrap: "bg-purple-950/70 text-purple-300 border-purple-700/60 shadow-[0_0_8px_rgba(168,85,247,0.2)]",
      dot: "bg-purple-400",
    },
  }[variant];

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-mono font-bold uppercase tracking-wider rounded-md border ${variantStyles.wrap} ${sizeClasses} ${className}`}
      {...props}
    >
      {dot && (
        <span
          className={`w-1.5 h-1.5 rounded-full shrink-0 ${variantStyles.dot} ${pulse ? "animate-pulse" : ""}`}
        />
      )}
      <span>{children}</span>
    </span>
  );
};
