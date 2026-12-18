import { ReactNode } from "react";

function formatInline(text: string): ReactNode[] {
  const parts = text.split(
    /(\[Read article\]\(https:\/\/news\.google\.com\/[^\s()]+\)|\*\*[^*]+\*\*|`[^`]+`)/g,
  );
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={idx}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={idx}>{part.slice(1, -1)}</code>;
    }
    if (
      part.startsWith("[Read article](https://news.google.com/") &&
      part.endsWith(")")
    ) {
      return (
        <a
          key={idx}
          href={part.slice(15, -1)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Read article
        </a>
      );
    }
    return part;
  });
}

export function MarkdownView({ content }: { content: string }) {
  const lines = content.split("\n");
  let tableEnd = -1;
  const cells = (line: string) =>
    line
      .trim()
      .slice(1, -1)
      .split("|")
      .map((s) => s.trim());

  return (
    <div className="markdown">
      {lines.map((line, i) => {
        if (i < tableEnd) return null;
        const trimmed = line.trim();
        if (
          /^\|.*\|$/.test(trimmed) &&
          /^\|[\s:|-]+\|$/.test(lines[i + 1]?.trim() || "")
        ) {
          tableEnd = i + 2;
          while (/^\|.*\|$/.test(lines[tableEnd]?.trim() || "")) tableEnd++;
          return (
            <table key={i}>
              <thead>
                <tr>
                  {cells(line).map((c, j) => (
                    <th key={j}>{formatInline(c)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lines.slice(i + 2, tableEnd).map((row, k) => (
                  <tr key={k}>
                    {cells(row).map((c, j) => (
                      <td key={j}>{formatInline(c)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          );
        }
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
