import React from "react";
import { LucideIcon } from "lucide-react";
import { Button } from "./Button";

export interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon: Icon,
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  className = "",
}) => {
  return (
    <div
      className={`p-8 text-center bg-surface/50 dark:bg-surface/70 border border-slate-800/80 rounded-2xl max-w-md mx-auto space-y-4 shadow-xl select-none font-sans my-4 ${className}`}
    >
      <div className="w-12 h-12 rounded-2xl bg-slate-800/80 dark:bg-slate-900 border border-slate-700/80 text-[var(--accent-primary)] flex items-center justify-center mx-auto shadow-md">
        <Icon className="w-6 h-6 stroke-[1.75]" />
      </div>
      <div className="space-y-1">
        <h3 className="text-sm font-bold font-display uppercase tracking-wider text-slate-100">
          {title}
        </h3>
        <p className="text-xs text-slate-400 font-mono leading-relaxed">{description}</p>
      </div>
      {(actionLabel || secondaryActionLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          {secondaryActionLabel && onSecondaryAction && (
            <Button variant="secondary" size="sm" onClick={onSecondaryAction}>
              {secondaryActionLabel}
            </Button>
          )}
          {actionLabel && onAction && (
            <Button variant="primary" size="sm" onClick={onAction}>
              {actionLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};
