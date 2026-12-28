import { useState, type FormEvent } from "react";
import { AlertCircle, Plus, RefreshCw, Trash2 } from "lucide-react";
import SubPage from "../components/SubPage";
import { useContextTerms } from "../hooks/useContextTerms";

/**
 * The user's own words (names, brands, jargon) that Soniox should recognize
 * and spell exactly as saved here. Applied from the next Start.
 */
export default function WordsPage() {
  const { terms, isLoading, error, addTerm, removeTerm } = useContextTerms();
  const [draft, setDraft] = useState("");

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    addTerm.mutate(draft, {
      // Keeps the next word if it is already being typed.
      onSuccess: () => setDraft((prev) => (prev === draft ? "" : prev)),
    });
  }

  return (
    <SubPage title="Moje slova">
      <form
        onSubmit={handleSubmit}
        className="glass flex items-center gap-2 rounded-lg p-3"
      >
        {/* `text-base` (16px): iOS Safari zooms the page into smaller
            inputs. No autocorrect or capitals: Soniox writes the word
            exactly as it is saved. */}
        <input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Nové slovo"
          aria-label="Nové slovo"
          maxLength={60}
          autoCapitalize="none"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="done"
          className="h-11 min-w-0 flex-1 rounded-full bg-glass-strong px-4 text-base text-ink placeholder:text-ink-muted focus-ring"
        />
        <button
          type="submit"
          disabled={!draft.trim() || addTerm.isPending}
          aria-label="Přidat slovo"
          className="grid size-11 flex-none place-items-center rounded-full bg-brand text-on-brand focus-ring disabled:opacity-50"
        >
          <Plus className="size-5.5" strokeWidth={2.4} />
        </button>
      </form>

      {error && (
        <div className="glass flex items-center gap-2 rounded-lg p-4 text-callout text-live">
          <AlertCircle className="size-5 shrink-0" />
          <span>{error.message}</span>
        </div>
      )}

      {isLoading && (
        <div className="flex justify-center py-8">
          <RefreshCw className="size-6 animate-spin text-ink-muted" />
        </div>
      )}

      {!isLoading && !error && terms.length === 0 && (
        <div className="rounded-lg border border-dashed border-hairline px-6 py-10 text-center text-callout text-ink-muted">
          Přidej jména, značky a odborné výrazy, které se v přepisu komolí.
        </div>
      )}

      {terms.length > 0 && (
        <ul className="glass divide-y divide-hairline rounded-lg">
          {terms.map(({ id, term }) => (
            <li
              key={id}
              className="flex items-center justify-between gap-3 py-1 pr-1.5 pl-4"
            >
              <span className="min-w-0 text-callout font-semibold break-words text-ink">
                {term}
              </span>
              <button
                type="button"
                onClick={() => removeTerm.mutate(id)}
                disabled={removeTerm.isPending}
                aria-label={`Smazat ${term}`}
                className="grid size-11 flex-none place-items-center rounded-full text-ink-muted focus-ring disabled:opacity-50"
              >
                <Trash2 className="size-5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </SubPage>
  );
}
