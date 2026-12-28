/**
 * livelife logo mark: a speech bubble with three waveform bars cut out of it
 * (from `livelife/assets/Logo`), colored via `currentColor`. `evenodd` makes
 * the bars holes, so whatever is behind the mark shows through them.
 */
export default function LivelifeMark({ className }: { className?: string }) {
  return (
    <svg viewBox="192 232 640 520" aria-hidden="true" className={className}>
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M392 232 H632 A200 200 0 0 1 832 432 V552 A200 200 0 0 1 632 752 H240 A48 48 0 0 1 192 704 V432 A200 200 0 0 1 392 232 Z M368 444 A32 32 0 0 1 432 444 V540 A32 32 0 0 1 368 540 Z M480 384 A32 32 0 0 1 544 384 V600 A32 32 0 0 1 480 600 Z M592 424 A32 32 0 0 1 656 424 V560 A32 32 0 0 1 592 560 Z"
      />
    </svg>
  );
}
