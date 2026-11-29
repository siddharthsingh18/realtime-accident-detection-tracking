import React, { forwardRef } from "react";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helperText?: string;
  error?: string;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, helperText, error, leftIcon, rightIcon, className = "", id, ...props }, ref) => {
    const inputId = id || (label ? label.toLowerCase().replace(/\s+/g, "-") : undefined);

    return (
      <div className="w-full space-y-1.5 font-sans">
        {label && (
          <label
            htmlFor={inputId}
            className="block text-xs font-semibold uppercase tracking-wider text-slate-300 dark:text-slate-300"
          >
            {label}
          </label>
        )}
        <div className="relative flex items-center">
          {leftIcon && (
            <span className="absolute left-3 text-slate-400 pointer-events-none flex items-center justify-center">
              {leftIcon}
            </span>
          )}
          <input
            id={inputId}
            ref={ref}
            aria-invalid={Boolean(error)}
            className={`w-full rounded-xl bg-slate-900/90 dark:bg-slate-950/90 border ${
              error
                ? "border-rose-500 focus:border-rose-400 focus:ring-rose-500/20"
                : "border-slate-700/80 dark:border-slate-800 focus:border-[var(--accent-primary)] focus:ring-[var(--accent-primary-dim)]"
            } text-xs text-slate-100 placeholder-slate-500 dark:placeholder-slate-500 px-3.5 py-2 transition duration-150 focus:outline-none focus:ring-2 shadow-inner ${
              leftIcon ? "pl-9" : ""
            } ${rightIcon ? "pr-9" : ""} ${className}`}
            {...props}
          />
          {rightIcon && (
            <span className="absolute right-3 text-slate-400 flex items-center justify-center">
              {rightIcon}
            </span>
          )}
        </div>
        {error ? (
          <p className="text-[11px] font-mono font-medium text-rose-400">{error}</p>
        ) : helperText ? (
          <p className="text-[11px] font-mono text-slate-400">{helperText}</p>
        ) : null}
      </div>
    );
  }
);

Input.displayName = "Input";
