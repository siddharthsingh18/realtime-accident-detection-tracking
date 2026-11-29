import React from "react";

export interface KbdProps extends React.HTMLAttributes<HTMLElement> {
  children: React.ReactNode;
  size?: "sm" | "md";
}

export const Kbd: React.FC<KbdProps> = ({ children, size = "md", className = "", ...props }) => {
  const sizeClasses = size === "sm" ? "px-1 py-0.2 text-[9px] min-w-4 h-4" : "px-1.5 py-0.5 text-[10px] min-w-5 h-5";

  return (
    <kbd
      className={`inline-flex items-center justify-center font-mono font-bold uppercase rounded-[4px] bg-slate-900/90 dark:bg-slate-950 text-slate-300 dark:text-slate-200 border border-slate-700/80 dark:border-slate-800 shadow-[inset_0_-1px_0_rgba(255,255,255,0.1),0_1px_2px_rgba(0,0,0,0.4)] select-none tracking-wider ${sizeClasses} ${className}`}
      {...props}
    >
      {children}
    </kbd>
  );
};
