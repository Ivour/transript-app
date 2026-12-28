import { Settings, X } from "lucide-react";
import LivelifeMark from "./LivelifeMark";

interface AppHeaderProps {
  /** Is `SettingsPanel` open? */
  isSettingsOpen: boolean;
  /** Tuning differs from the defaults, see `isTuningModified`. */
  isModified: boolean;
  onToggleSettings: () => void;
}

/**
 * Floating header over the transcript: brand pill on the left, settings
 * button on the right (everything else, incl. usage and sign-out, is in
 * `SettingsPanel`). Absolutely positioned so cards scroll under the frosted
 * fade (`ll-header-fade`).
 */
export default function AppHeader({
  isSettingsOpen,
  isModified,
  onToggleSettings,
}: AppHeaderProps) {
  const Icon = isSettingsOpen ? X : Settings;

  return (
    <header className="absolute inset-x-0 top-0 z-10 flex items-center justify-between px-4 pt-(--safe-top) pb-3">
      <div className="ll-header-fade" />
      <div className="glass flex h-11 items-center gap-2 rounded-full pr-4 pl-3">
        <LivelifeMark className="h-5.5 w-7.5 flex-none text-brand-ink" />
        <span className="font-rounded text-wordmark text-ink">livelife</span>
      </div>
      <button
        type="button"
        onClick={onToggleSettings}
        aria-expanded={isSettingsOpen}
        aria-label={
          isSettingsOpen
            ? "Zavřít nastavení"
            : `Otevřít nastavení${isModified ? " (změněno oproti výchozímu)" : ""}`
        }
        className="glass relative grid size-11 place-items-center rounded-full text-ink focus-ring"
      >
        <Icon className="size-5.5" />
        {isModified && !isSettingsOpen && (
          <span className="absolute top-0 right-0 size-2.5 rounded-full bg-warn ring-2 ring-surface-solid" />
        )}
      </button>
    </header>
  );
}
