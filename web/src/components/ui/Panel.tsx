import React from "react";

export interface PanelProps extends React.HTMLAttributes<HTMLDivElement> {
  title?: string;
  subtitle?: string;
  icon?: React.ReactNode;
  headerAction?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
}

export const Panel: React.FC<PanelProps> = ({
  title,
  subtitle,
  icon,
  headerAction,
  footer,
  children,
  className = "",
  ...props
}) => {
  return (
    <div
      className={`rounded-2xl bg-surface/75 dark:bg-surface/85 backdrop-blur-md border border-[var(--border-base)] shadow-[var(--elevation-2-shadow)] flex flex-col overflow-hidden font-sans ${className}`}
      {...props}
    >
      {(title || headerAction) && (
        <div className="px-4 py-3 border-b border-slate-800/80 flex items-center justify-between gap-3 shrink-0 bg-slate-900/40">
          <div className="flex items-center gap-2.5">
            {icon && <span className="text-[var(--accent-primary)]">{icon}</span>}
            <div>
              {title && (
                <h3 className="text-xs font-bold uppercase tracking-wider font-display text-slate-100">
                  {title}
                </h3>
              )}
              {subtitle && (
                <p className="text-[10px] text-slate-400 font-mono leading-tight">{subtitle}</p>
              )}
            </div>
          </div>
          {headerAction && <div className="flex items-center gap-2">{headerAction}</div>}
        </div>
      )}
      <div className="p-4 flex-1">{children}</div>
      {footer && (
        <div className="px-4 py-2.5 bg-slate-900/60 border-t border-slate-800/80 text-xs shrink-0">
          {footer}
        </div>
      )}
    </div>
  );
};
