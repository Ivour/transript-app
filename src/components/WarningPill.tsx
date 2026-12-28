import type { LucideIcon } from "lucide-react";

/** Small orange notice under the header (weak signal, unexpected mic). */
export default function WarningPill({
  icon: Icon,
  text,
}: {
  icon: LucideIcon;
  text: string;
}) {
  return (
    <span className="glass inline-flex h-8 max-w-full items-center gap-2 rounded-full px-3 text-footnote text-warn-ink">
      <Icon className="size-4 flex-none" strokeWidth={2.4} />
      <span className="truncate">{text}</span>
    </span>
  );
}
