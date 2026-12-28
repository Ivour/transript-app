import type { ReactNode } from "react";
import { cn } from "../lib/cn";

/** Building blocks of `SettingsPanel`. */

export function Row({
  label,
  value,
  children,
}: {
  label: string;
  value?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex h-12 items-center justify-between gap-3 px-3.5">
      <span className="text-footnote font-semibold text-ink">
        {label}
        {value && (
          <span className="ml-1.5 font-normal text-ink-muted">{value}</span>
        )}
      </span>
      {children}
    </div>
  );
}

/** Group of rows (iOS-settings style inset list). */
export function Section({ children }: { children: ReactNode }) {
  return (
    <div className="divide-y divide-hairline rounded-sm bg-glass-strong">
      {children}
    </div>
  );
}

/** Small segmented control: one of a few values. */
export function Choice<T extends string | number>({
  options,
  value,
  onChange,
  disabled,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (next: T) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex shrink-0 rounded-full bg-glass-strong p-0.5 ring-1 ring-hairline">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          disabled={disabled}
          onClick={() => onChange(option.value)}
          className={cn(
            "rounded-full px-2.5 py-1 text-caption font-semibold transition-colors disabled:opacity-50",
            option.value === value
              ? "bg-brand text-on-brand"
              : "bg-transparent text-ink-muted",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
