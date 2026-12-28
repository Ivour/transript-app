import { Link } from "react-router";
import { BarChart2, BookA, ChevronRight, LogOut } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import type { Theme } from "../hooks/useTheme";
import { CHUNK_OPTIONS_MS, type TuningSettings } from "../lib/tuning";
import { cn } from "../lib/cn";
import { Choice, Row, Section } from "./SettingsRows";

interface SettingsPanelProps {
  tuning: TuningSettings;
  onTuningChange: (next: TuningSettings) => void;
  isLowSignal: boolean;
  onLowSignalChange: (isLowSignal: boolean) => void;
  /**
   * True while a session is starting/active: tuning and weak signal are baked
   * into it at start. The theme can be switched any time.
   */
  locked: boolean;
  theme: Theme;
  onToggleTheme: () => void;
  onSignOut: () => void;
}

const menuRowClassName =
  "flex h-12 w-full items-center gap-3 px-3.5 text-left text-footnote font-semibold text-ink focus-ring";

/**
 * Everything that is changed only now and then, under the header's settings
 * button, so the dock keeps just what is needed during a conversation.
 * Presentational: the values live in the page.
 *
 * Max height = the space between the header and the (closed) dock.
 */
export default function SettingsPanel({
  tuning,
  onTuningChange,
  isLowSignal,
  onLowSignalChange,
  locked,
  theme,
  onToggleTheme,
  onSignOut,
}: SettingsPanelProps) {
  return (
    <section
      aria-label="Nastavení"
      className="glass absolute inset-x-4 top-[calc(var(--safe-top)+--spacing(14))] z-20 flex max-h-[calc(100%_-_var(--safe-top)_-_var(--dock-bottom)_-_--spacing(52))] flex-col overflow-hidden rounded-lg"
    >
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto p-3 scrollbar-none">
        {locked && (
          <p className="rounded-sm bg-warn/15 px-3.5 py-2.5 text-caption text-warn-ink">
            Zvuk, češtinu a slabý signál jde měnit jen před spuštěním přepisu.
            Zastav přepis, změň je a spusť znovu.
          </p>
        )}

        <Section>
          <Row label="Potlačení šumu">
            <Switch
              checked={tuning.noiseSuppression}
              onCheckedChange={(checked) =>
                onTuningChange({ ...tuning, noiseSuppression: checked })
              }
              disabled={locked}
              aria-label="Potlačení šumu"
            />
          </Row>

          <Row label="Jen čeština (striktně)">
            <Switch
              checked={tuning.strictLanguageHints}
              onCheckedChange={(checked) =>
                onTuningChange({ ...tuning, strictLanguageHints: checked })
              }
              disabled={locked}
              aria-label="Jen čeština (striktně)"
            />
          </Row>

          <Row label="Velikost kousků zvuku" value="ms">
            <Choice
              options={CHUNK_OPTIONS_MS.map((ms) => ({
                value: ms as number,
                label: `${ms}`,
              }))}
              value={tuning.chunkMs}
              onChange={(next) => onTuningChange({ ...tuning, chunkMs: next })}
              disabled={locked}
            />
          </Row>

          <Row label="Slabý signál">
            <Switch
              checked={isLowSignal}
              onCheckedChange={onLowSignalChange}
              disabled={locked}
              aria-label="Slabý signál"
            />
          </Row>
        </Section>

        <Section>
          {/* The label makes the whole row tappable. */}
          <label className={cn(menuRowClassName, "cursor-pointer")}>
            <span className="flex-1">Tmavý režim</span>
            <Switch checked={theme === "dark"} onCheckedChange={onToggleTheme} />
          </label>
        </Section>

        <Section>
          <Link to="/words" className={menuRowClassName}>
            <BookA className="size-5" />
            <span className="flex-1">Moje slova</span>
            <ChevronRight className="size-5 text-ink-muted" />
          </Link>
          <Link to="/usage" className={menuRowClassName}>
            <BarChart2 className="size-5" strokeWidth={2.4} />
            <span className="flex-1">Využití</span>
            <ChevronRight className="size-5 text-ink-muted" />
          </Link>
          <button type="button" onClick={onSignOut} className={menuRowClassName}>
            <LogOut className="size-5" />
            Odhlásit se
          </button>
        </Section>
      </div>
    </section>
  );
}
