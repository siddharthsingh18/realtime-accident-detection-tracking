import React from "react";

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label?: string;
  description?: string;
  size?: "sm" | "md";
  id?: string;
}

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  label,
  description,
  size = "md",
  id,
}) => {
  const switchId = id || (label ? label.toLowerCase().replace(/\s+/g, "-") : undefined);

  const dimensions =
    size === "sm"
      ? { track: "h-5 w-9", thumb: "h-3.5 w-3.5", translate: "translate-x-4" }
      : { track: "h-6 w-11", thumb: "h-5 w-5", translate: "translate-x-5" };

  return (
    <div className="flex items-center justify-between gap-4 font-sans select-none">
      {(label || description) && (
        <label htmlFor={switchId} className="cursor-pointer space-y-0.5">
          {label && <div className="text-xs font-semibold text-slate-200 dark:text-slate-200">{label}</div>}
          {description && <div className="text-[11px] text-slate-400 dark:text-slate-400 leading-snug">{description}</div>}
        </label>
      )}
      <button
        id={switchId}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => !disabled && onChange(!checked)}
        className={`relative inline-flex ${dimensions.track} shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-app)] disabled:opacity-50 disabled:cursor-not-allowed ${
          checked
            ? "bg-[var(--accent-primary)] shadow-[var(--accent-primary-glow)]"
            : "bg-slate-800 dark:bg-slate-900 border-slate-700 dark:border-slate-800"
        }`}
      >
        <span
          className={`pointer-events-none inline-block ${dimensions.thumb} transform rounded-full bg-white shadow-md ring-0 transition duration-200 ease-in-out ${
            checked ? dimensions.translate : "translate-x-0"
          }`}
        />
      </button>
    </div>
  );
};
