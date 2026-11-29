import React, { forwardRef } from "react";
import { Loader2 } from "lucide-react";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "icon";
export type ButtonSize = "xs" | "sm" | "md" | "lg";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  leftIcon?: React.ReactNode;
  rightIcon?: React.ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = "primary",
      size = "md",
      isLoading = false,
      leftIcon,
      rightIcon,
      children,
      className = "",
      disabled,
      ...props
    },
    ref
  ) => {
    const sizeClasses = {
      xs: "px-2 py-0.5 text-[11px] h-6 rounded-md gap-1",
      sm: "px-2.5 py-1 text-xs h-8 rounded-lg gap-1.5",
      md: "px-3.5 py-1.5 text-xs font-semibold h-9 rounded-xl gap-2",
      lg: "px-5 py-2.5 text-sm font-bold h-11 rounded-xl gap-2.5",
    }[size];

    const variantClasses = {
      primary:
        "bg-[var(--accent-primary)] text-[var(--accent-primary-fg)] font-bold shadow-[var(--accent-primary-glow)] hover:brightness-110 active:brightness-95 border border-[var(--accent-primary)]",
      secondary:
        "bg-surface/80 hover:bg-elevated text-slate-200 dark:text-slate-100 hover:text-white border border-[var(--border-base)] hover:border-[var(--border-prominent)] shadow-sm",
      ghost:
        "bg-transparent text-slate-400 hover:text-white hover:bg-white/5 dark:hover:bg-slate-800/50 border border-transparent",
      danger:
        "bg-rose-600/90 hover:bg-rose-500 text-white font-bold border border-rose-500 shadow-[0_0_15px_rgba(239,68,68,0.3)] active:bg-rose-700",
      icon: "p-1.5 text-slate-400 hover:text-white hover:bg-slate-800/80 rounded-lg border border-[var(--border-subtle)] hover:border-[var(--border-base)] shrink-0",
    }[variant];

    return (
      <button
        ref={ref}
        disabled={disabled || isLoading}
        className={`inline-flex items-center justify-center font-sans tracking-wide transition-all duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-app)] active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none select-none cursor-pointer ${sizeClasses} ${variantClasses} ${className}`}
        {...props}
      >
        {isLoading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          leftIcon && <span className="shrink-0">{leftIcon}</span>
        )}
        {children && <span>{children}</span>}
        {!isLoading && rightIcon && <span className="shrink-0">{rightIcon}</span>}
      </button>
    );
  }
);

Button.displayName = "Button";
