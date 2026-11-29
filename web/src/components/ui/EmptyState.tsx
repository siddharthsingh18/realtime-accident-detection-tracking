import React from "react";
import { LucideIcon } from "lucide-react";
import { Button } from "./Button";

export interface EmptyStateProps {
  icon?: LucideIcon | React.ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  action?: { label: string; onClick: () => void };
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  className?: string;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  actionLabel,
  onAction,
  action,
  secondaryActionLabel,
  onSecondaryAction,
  className = "",
}) => {
  const finalActionLabel = actionLabel || action?.label;
  const finalOnAction = onAction || action?.onClick;

  // Check if icon is a Lucide component or already rendered element
  const renderIcon = () => {
    if (!icon) return null;
    if (React.isValidElement(icon)) return icon;
    const IconComp = icon as LucideIcon;
    return <IconComp className="w-6 h-6 stroke-[1.75]" />;
  };

  return (
    <div
      role="status"
      className={`p-8 text-center bg-surface/50 dark:bg-surface/70 border border-slate-800/80 rounded-2xl max-w-md mx-auto space-y-4 shadow-xl select-none font-sans my-4 ${className}`}
    >
      {icon && (
        <div className="w-12 h-12 rounded-2xl bg-slate-800/80 dark:bg-slate-900 border border-slate-700/80 text-[var(--accent-primary)] flex items-center justify-center mx-auto shadow-md">
          {renderIcon()}
        </div>
      )}
      <div className="space-y-1">
        <h3 className="text-sm font-bold font-display uppercase tracking-wider text-slate-100">
          {title}
        </h3>
        <p className="text-xs text-slate-400 font-mono leading-relaxed">{description}</p>
      </div>
      {(finalActionLabel || secondaryActionLabel) && (
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          {finalActionLabel && finalOnAction && (
            <Button variant="primary" size="sm" onClick={finalOnAction}>
              {finalActionLabel}
            </Button>
          )}
          {secondaryActionLabel && onSecondaryAction && (
            <Button variant="secondary" size="sm" onClick={onSecondaryAction}>
              {secondaryActionLabel}
            </Button>
          )}
        </div>
      )}
    </div>
  );
};
