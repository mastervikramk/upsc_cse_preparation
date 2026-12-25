import { useEffect, useState } from "react";
import { study, useStudy } from "./study";
import "./Overlap.css";
import { Figure } from "./Motion";
import { useIndicator, usePanel } from "./navigation";

type Theme = {
  id: number;
  name: string;
  subject: string;
  topic: number;
  group: string;
  paper: string;
  links: number[];
};
type Sheet = {
  theme_id: number;
  reference: string;
  reviews: number;
  due: string;
  last_review: string | null;
};
type Plan = { today: string; themes: Theme[]; sheets: Sheet[] };
const prelim = (t: Theme) => t.paper === "prelims_gs";
const label = (t: Theme) =>
  (prelim(t) ? "Prelims" : t.paper.toUpperCase()) + " · " + t.subject;
const tabs = ["Overlap", "Extra Prelims", "Extra Mains", "Due for revision"];

export function Overlap({ onUpdate }: { onUpdate: () => void }) {
  const { auth, practiceTheme, stages, target } = useStudy();
  const [plan, setPlan] = useState<Plan>();
  const [tab, setTab] = useState(target.sheet ? 3 : 0);
  useEffect(() => {
    if (plan && target.sheet)
      document
        .getElementById("sheet-" + target.sheet)
        ?.scrollIntoView({ block: "center" });
  }, [!!plan, target.sheet]);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [error, fail] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!auth) return;
    let alive = true;
    function refresh() {
      if (auth)
        study<Plan>("overlap")
          .then((p) => {
            if (alive) setPlan(p);
          })
          .catch((e) => {
            if (alive) fail(String(e));
          });
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => {
      alive = false;
      window.removeEventListener("focus", refresh);
    };
  }, [auth?.id]);
  const choices = useIndicator<HTMLDivElement>(plan ? tab : -1);
  const panel = usePanel<HTMLElement>(plan ? tab + filter + search : "");
  if (!plan) return <p>{error || "Loading revision sheets…"}</p>;
  const linked = new Map<number, Theme[]>();
  for (const t of plan.themes)
    for (const id of t.links) linked.set(id, [...(linked.get(id) || []), t]);
  const sheets = new Map(plan.sheets.map((s) => [s.theme_id, s]));
  const groups = plan.themes
    .filter((t) => !prelim(t) || !t.links.length)
    .map((t) => {
      const matches = linked.get(t.id) || [];
      const sheet = sheets.get(t.id);
      return {
        t,
        matches,
        sheet,
        kind: matches.length ? 0 : prelim(t) ? 1 : 2,
        due: !!sheet && sheet.due <= plan.today,
      };
    });
  const belongs = (g: (typeof groups)[number], i: number) =>
    i === 3 ? g.due : g.kind === i;
  const options = Array.from(
    new Set(
      groups
        .filter((g) => belongs(g, tab))
        .flatMap((g) => [g.t, ...g.matches].map(label)),
    ),
  ).sort();
  const rows = groups.filter(
    (g) =>
      belongs(g, tab) &&
      (!filter || [g.t, ...g.matches].some((t) => label(t) === filter)) &&
      [
        g.sheet?.reference,
        ...[g.t, ...g.matches].flatMap((t) => [label(t), t.group, t.name]),
      ]
        .join(" ")
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  async function update(id: number, body: object) {
    if (!auth) return;
    setBusy(true);
    fail("");
    try {
      const sheet = await study<Sheet>("overlap/" + id, body);
      onUpdate();
      setPlan(
        (p) =>
          p && {
            ...p,
            sheets: [...p.sheets.filter((s) => s.theme_id !== id), sheet],
          },
      );
    } catch (e) {
      fail(String(e));
    } finally {
      setBusy(false);
    }
  }
  function link(t: Theme) {
    const confidence = stages[t.id]?.confidence;
    return (
      <button
        key={t.id}
        className="sheet-link"
        onClick={() => practiceTheme(t.paper, t.topic, t.id)}
      >
        {t.name}
        {confidence != null ? " · " + confidence + "/5" : ""} →
      </button>
    );
  }
  return (
    <section className="card sheet-plan" ref={panel}>
      <h2>A4 revision plan</h2>
      <p>
        One shared core, two exam margins. Group related topics on the same
        sheet. Extra means no close match in the other syllabus.
      </p>
      <div className="sheet-tabs" ref={choices}>
        {tabs.map((name, i) => (
          <button
            key={name}
            aria-pressed={tab === i}
            onClick={() => {
              setTab(i);
              setFilter("");
              setSearch("");
            }}
          >
            {name} · {groups.filter((g) => belongs(g, i)).length}
          </button>
        ))}
      </div>
      <div className="sheet-filters">
        <select
          aria-label="Revision subject"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="">All subjects</option>
          {options.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <input
          type="search"
          aria-label="Search revision plan"
          placeholder="Find a theme or sheet number"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <small>
        <Figure id="revision.groups" value={rows.length} ms={300} /> suggested
        groups ·{" "}
        <Figure id="revision.references" value={plan.sheets.length} ms={300} />{" "}
        references saved across all subjects
      </small>
      {error && <p role="alert">{error}</p>}
      {rows.length === 0 && (
        <p>
          {tab === 3 && !filter && !search
            ? "No sheets due today. Save a sheet reference for a first review tomorrow."
            : "No matching themes."}
        </p>
      )}
      {Array.from(new Set(rows.map((g) => label(g.t)))).map((subject) => {
        const entries = rows.filter((g) => label(g.t) === subject);
        return (
          <details key={tab + subject} open={!!filter || !!search || tab === 3}>
            <summary>
              {subject} · {entries.length}
            </summary>
            {entries.map(({ t, matches, sheet, kind, due }) => (
              <details
                key={t.id}
                className="sheet-entry"
                id={"sheet-" + t.id}
                open={target.sheet === t.id}
              >
                <summary>
                  {t.name}{" "}
                  {matches.length > 0 && (
                    <small>
                      {" "}
                      · {matches.length} Prelims{" "}
                      {matches.length === 1 ? "link" : "links"}
                    </small>
                  )}{" "}
                  {sheet && (
                    <strong>
                      {" "}
                      · {sheet.reference} {due ? " · Due" : ""}
                    </strong>
                  )}
                </summary>
                {t.group && <small>{t.group}</small>}
                {kind === 0 && (
                  <>
                    <h4>Shared core</h4>
                    <p>
                      Draw {t.name} in the centre. Connect the concepts below.
                      Keep only the links that fit your sheet.
                    </p>
                  </>
                )}
                {kind !== 2 && (
                  <>
                    <h4>Prelims · recall</h4>
                    <p>
                      Add definitions, distinctions, exceptions and one trap
                      from a past question.
                    </p>
                    {(kind === 1 ? [t] : matches).map((m) => (
                      <div key={m.id}>
                        <small>
                          {m.subject} · {m.group}
                        </small>{" "}
                        {link(m)}
                      </div>
                    ))}
                  </>
                )}
                {kind !== 1 && (
                  <>
                    <h4>Mains · analysis</h4>
                    <p>
                      {t.paper === "essay"
                        ? "Collect a thesis, an opposing view, an anecdote and a closing idea."
                        : t.paper === "gs4"
                          ? "Add a value conflict, stakeholders, options and a reasoned decision."
                          : "Add causes, effects, a counterargument, an example and a practical way forward."}
                    </p>
                    {link(t)}
                  </>
                )}
                <form
                  className="sheet-filters"
                  onSubmit={(e) => {
                    e.preventDefault();
                    update(t.id, {
                      reference: new FormData(e.currentTarget).get("reference"),
                    });
                  }}
                >
                  <input
                    required
                    maxLength={80}
                    name="reference"
                    aria-label={"Sheet reference for " + t.name}
                    defaultValue={sheet?.reference}
                    placeholder="A4 reference, e.g. ECO-03"
                  />
                  <button className="primary" disabled={busy}>
                    Save reference
                  </button>
                </form>
                {sheet && (
                  <>
                    <p>
                      {sheet.reviews}{" "}
                      {sheet.reviews === 1 ? "review" : "reviews"} · Next review{" "}
                      {sheet.due}
                    </p>
                    {sheet.last_review !== plan.today && (
                      <>
                        <p>
                          Cover the sheet. Redraw it from memory, then check
                          what you missed.
                        </p>
                        <div className="sheet-tabs">
                          <button
                            disabled={busy}
                            onClick={() => update(t.id, { recall: "again" })}
                          >
                            Review tomorrow
                          </button>
                          <button
                            disabled={busy}
                            onClick={() => update(t.id, { recall: "good" })}
                          >
                            Recalled well
                          </button>
                        </div>
                      </>
                    )}
                  </>
                )}
              </details>
            ))}
          </details>
        );
      })}
    </section>
  );
}
