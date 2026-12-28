import { memo } from "react";
import { Users, X } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { SPEAKER_BORDERS, type SpeakerItem } from "../lib/transcript";
import { cn } from "../lib/cn";

interface SpeakerButtonProps {
  speakers: SpeakerItem[];
  isFiltered: boolean;
  /** Somebody hidden is speaking right now. */
  isHiddenTalking: boolean;
  /** Is `SpeakerPanel` open? */
  isOpen: boolean;
  onClick: () => void;
}

/**
 * Dock button for choosing who is shown: "Všichni", or "2/7" (shown/all)
 * while somebody is hidden. The dot says a hidden speaker is talking.
 *
 * Always rendered and with a fixed width: Stop is right next to it and must
 * not move under the finger when a second speaker appears (or disappears,
 * when Soniox takes an id back) or when the label changes.
 */
export function SpeakerButton({
  speakers,
  isFiltered,
  isHiddenTalking,
  isOpen,
  onClick,
}: SpeakerButtonProps) {
  const shownCount = speakers.filter((speaker) => speaker.isVisible).length;
  // With a single speaker there is nobody to choose from.
  const isDisabled = speakers.length < 2;
  const Icon = isOpen ? X : Users;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={isDisabled}
      aria-expanded={isOpen}
      aria-label={
        isFiltered
          ? `Výběr mluvčích, zobrazeno ${shownCount}/${speakers.length}${isHiddenTalking ? ", mluví někdo skrytý" : ""}`
          : "Výběr mluvčích, zobrazeni všichni"
      }
      className={cn(
        "relative flex h-12 w-25 flex-none items-center justify-center gap-1.5 rounded-full bg-glass-strong text-footnote font-semibold whitespace-nowrap tabular-nums focus-ring disabled:opacity-50",
        isFiltered ? "text-brand-ink" : "text-ink",
      )}
    >
      <Icon className="size-5 flex-none" strokeWidth={2.4} />
      {isFiltered ? `${shownCount}/${speakers.length}` : "Všichni"}
      {isHiddenTalking && (
        <span className="absolute top-0 right-0.5 size-2.5 rounded-full bg-warn ring-2 ring-surface-solid" />
      )}
    </button>
  );
}

interface SpeakerPanelProps {
  speakers: SpeakerItem[];
  isFiltered: boolean;
  onToggle: (speakerId: string) => void;
  onShowAll: () => void;
}

/**
 * List inside the dock with a switch per Soniox speaker id. The last words
 * (hidden speakers included) are what tells a TV from a person, an id alone
 * says nothing. The dock is bottom-anchored and grows upwards, so the button
 * stays under the thumb; the newest text is covered while choosing (kept
 * simple on purpose, the transcript doesn't move).
 */
export const SpeakerPanel = memo(function SpeakerPanel({
  speakers,
  isFiltered,
  onToggle,
  onShowAll,
}: SpeakerPanelProps) {
  return (
    <section
      aria-label="Výběr mluvčích"
      className="flex max-h-[45dvh] flex-col overflow-hidden rounded-(--dock-inner-radius) bg-glass-strong"
    >
      <div className="flex h-12 flex-none items-center justify-between pr-2 pl-4">
        <h2 className="text-callout font-semibold text-ink">
          Kdo se zobrazuje
        </h2>
        <button
          type="button"
          onClick={onShowAll}
          disabled={!isFiltered}
          className="h-9 rounded-full bg-glass-strong px-3.5 text-footnote font-semibold text-ink focus-ring disabled:opacity-50"
        >
          Všichni
        </button>
      </div>

      <ul className="min-h-0 divide-y divide-hairline overflow-y-auto border-y border-hairline scrollbar-none">
        {speakers.map((speaker) => (
          <li key={speaker.id}>
            {/* The label makes the whole row tappable. */}
            <label className="flex h-12 cursor-pointer items-center gap-2.5 px-4">
              {/* Same color as the speaker's cards; a dot made of border,
                  the only form these colors exist in. */}
              <span
                className={cn(
                  "size-3 flex-none rounded-full border-[6px]",
                  SPEAKER_BORDERS[speaker.colorIndex % SPEAKER_BORDERS.length],
                )}
              />
              <span
                className={cn(
                  "flex-none text-callout font-semibold tabular-nums",
                  speaker.isVisible ? "text-ink" : "text-ink-muted",
                )}
              >
                id {speaker.id}
              </span>
              <span className="min-w-0 flex-1 truncate text-footnote text-ink-muted">
                {speaker.lastWords}
              </span>
              <Switch
                checked={speaker.isVisible}
                onCheckedChange={() => onToggle(speaker.id)}
              />
            </label>
          </li>
        ))}
      </ul>

      <p className="flex-none px-4 py-2.5 text-caption text-ink-muted">
        Když někoho skryješ, skryjí se i nové hlasy.
      </p>
    </section>
  );
});
