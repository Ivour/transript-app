import { useSyncExternalStore, type CSSProperties } from "react";
import { ListFilter } from "lucide-react";
import {
  dbToNoiseGateAmount,
  noiseGateAmountToSliderPosition,
  noiseGateAmountToThresholdDb,
  sliderPositionToNoiseGateAmount,
} from "../audio/constants";
import type { MicLevelStore } from "../lib/micLevel";

interface LevelFilterProps {
  /** Current gate amount, 0 (off) .. 1 (aggressive). */
  amount: number;
  onAmountChange: (amount: number) => void;
  /** Live smoothed mic input level (dBFS), from the AudioWorklet envelope follower. */
  micLevel: MicLevelStore;
}

/**
 * The moving bar. Its own component so that the ~10 level updates per second
 * re-render this one `<span>` and nothing else.
 */
function LevelBar({ micLevel }: { micLevel: MicLevelStore }) {
  const levelDb = useSyncExternalStore(micLevel.subscribe, micLevel.get);
  const position = noiseGateAmountToSliderPosition(dbToNoiseGateAmount(levelDb));
  const style = { "--lvl": `${position * 100}%` } as CSSProperties;

  return <span className="ll-meter-level" style={style} />;
}

/**
 * "Sensitivity" (noise gate) slider drawn directly over the live mic level
 * meter. Left = gate off (default), right = aggressive gating; reduces
 * quieter background sources like a TV, independent from Soniox.
 *
 * The level bar and the thumb share one scale (dB, with the quiet end
 * stretched: `noiseGateAmountToSliderPosition`), so the gate opens when the
 * bar reaches the thumb. It closes again only 8 dB lower (`GATE_HYSTERESIS_DB`
 * in the worklet, keeps word endings), so a bar inside the hatched part doesn't
 * mean "muted right now". Levels below the gentlest threshold read as 0.
 * The value label shows the real dB threshold so it can be calibrated
 * against a real mic/room.
 */
export default function LevelFilter({
  amount,
  onAmountChange,
  micLevel,
}: LevelFilterProps) {
  const isOff = amount <= 0;
  const thresholdDb = noiseGateAmountToThresholdDb(amount);
  const position = noiseGateAmountToSliderPosition(amount);
  const meterStyle = { "--p": `${position * 100}%` } as CSSProperties;

  return (
    <div className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-full bg-glass-strong px-4 text-ink">
      <ListFilter className="size-5.5 flex-none" />
      <div className="ll-meter" style={meterStyle}>
        <LevelBar micLevel={micLevel} />
        <input
          type="range"
          className="ll-range focus-ring"
          min={0}
          max={100}
          step={1}
          value={Math.round(position * 100)}
          onChange={(event) =>
            onAmountChange(
              sliderPositionToNoiseGateAmount(Number(event.target.value) / 100),
            )
          }
          aria-label="Citlivost mikrofonu — potlačení tišších zvuků v okolí"
          aria-valuetext={isOff ? "Vypnuto" : `${Math.round(thresholdDb)} dB`}
        />
      </div>
      <span className="min-w-11.5 text-right text-footnote text-ink-muted tabular-nums">
        {isOff ? "Vyp" : `${Math.round(thresholdDb)} dB`}
      </span>
    </div>
  );
}
