import { ReactNode } from "react";

function formatInline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={idx}>{part.slice(1, -1)}</code>;
    }
    return part;
  });
}

export function MarkdownView({ content }: { content: string }) {
  const lines = content.split("\n");

  return (
    <div className="markdown">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="md-spacer" />;
        if (trimmed.startsWith("### ")) {
          return <h4 key={i}>{formatInline(trimmed.slice(4))}</h4>;
        }
        if (trimmed.startsWith("## ")) {
          return <h3 key={i}>{formatInline(trimmed.slice(3))}</h3>;
        }
        if (trimmed.startsWith("- ")) {
          return <li key={i}>{formatInline(trimmed.slice(2))}</li>;
        }
        return <p key={i}>{formatInline(trimmed)}</p>;
      })}
    </div>
  );
}
