import { Check, ChevronRight } from "lucide-react";
import { paperNames } from "./Workspace";

const groups = [
  { name: "Prelims", papers: ["prelims_gs", "csat"] },
  { name: "Mains", papers: ["essay", "gs1", "gs2", "gs3", "gs4"] },
];

export function PaperOptions({
  selected,
  pending,
  choose,
}: {
  selected: string;
  pending?: string;
  choose: (id: string) => void;
}) {
  return (
    <>
      {groups.map((group) => (
        <div role="group" key={group.name} aria-label={group.name + " paper"}>
          <small>{group.name}</small>
          {group.papers.map((id) => (
            <button
              key={id}
              aria-label={paperNames[id]}
              aria-pressed={id === selected}
              aria-busy={pending === id}
              onClick={() => choose(id)}
            >
              {paperNames[id].split(" · ")[1]}
              {id === "csat" ? " · CSAT" : ""}
              {selected === id ? <Check /> : <ChevronRight />}
            </button>
          ))}
        </div>
      ))}
    </>
  );
}
