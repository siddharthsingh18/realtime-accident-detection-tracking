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
