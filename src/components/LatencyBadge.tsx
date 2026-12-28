/** 380 -> "380 ms", 2400 -> "2,4 s". */
function formatMs(ms: number) {
  return ms < 1000
    ? `${Math.round(ms)} ms`
    : `${(ms / 1000).toFixed(1).replace(".", ",")} s`;
}

/**
 * How long it takes from a spoken word to its text (median, see
 * `lib/latencyStats.ts`). Just the number, no label (user's decision). Stays
 * after Stop, until the next Start. Fixed width, so the slider next to it
 * doesn't resize with the number.
 */
export default function LatencyBadge({ ms }: { ms: number | null }) {
  return (
    <div
      title="Od slova po text"
      className="grid h-12 w-18 flex-none place-items-center rounded-full bg-glass-strong text-footnote font-semibold text-ink tabular-nums"
    >
      {ms !== null ? formatMs(ms) : "–"}
    </div>
  );
}
