import type { ReactNode } from "react";
import { Link } from "react-router";
import { ArrowLeft } from "lucide-react";

interface SubPageProps {
  title: string;
  /** Optional button, shown in its own glass pill on the right. */
  action?: ReactNode;
  children: ReactNode;
}

/**
 * Shell of the pages opened from the settings. Same look as TranscribePage:
 * ambient glow background, floating glass header, content scrolling under its
 * fade (`ll-feed` mask).
 */
export default function SubPage({ title, action, children }: SubPageProps) {
  return (
    <div className="ll-app fixed inset-0 overflow-hidden text-ink">
      <header className="absolute inset-x-0 top-0 z-10 flex items-center justify-between px-4 pt-(--safe-top) pb-3">
        <div className="ll-header-fade" />
        <div className="glass flex h-11 items-center gap-1 rounded-full pr-4 pl-0.5">
          <Link
            to="/"
            aria-label="Zpět na přepis"
            title="Zpět na přepis"
            className="grid size-11 place-items-center rounded-full text-ink focus-ring"
          >
            <ArrowLeft className="size-5.5" strokeWidth={2.4} />
          </Link>
          <span className="font-rounded text-title text-ink">{title}</span>
        </div>
        {action && (
          <div className="glass flex h-11 items-center rounded-full px-0.5">
            {action}
          </div>
        )}
      </header>

      <main className="ll-feed h-full overflow-y-auto px-4 pt-[calc(var(--safe-top)+--spacing(22))] pb-[calc(var(--safe-bottom)+--spacing(6))]">
        <div className="mx-auto flex w-full max-w-lg flex-col gap-3">
          {children}
        </div>
      </main>
    </div>
  );
}
