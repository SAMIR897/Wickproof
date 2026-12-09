// Draws the small part of Markdown that content.ts uses.
import { useState, type ReactNode } from "react";
import { slugOf } from "./content";

type Props = { text: string; widget: (name: string) => ReactNode; go: (to: string) => void };

export function Markdown({ text, widget, go }: Props) {
  const inline = (s: string): ReactNode[] =>
    s.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/).map((part, i) => {
      if (part.startsWith("**")) return <b key={i}>{part.slice(2, -2)}</b>;
      if (part.startsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
      const a = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (!a) return part;
      if (a[2].startsWith("http")) return <a key={i} href={a[2]} target="_blank" rel="noreferrer">{a[1]}</a>;
      return <a key={i} href={a[2]} onClick={(e) => !e.metaKey && !e.ctrlKey && (e.preventDefault(), go(a[2]))}>{a[1]}</a>;
    });
  const cells = (line: string) => line.split("|").slice(1, -1).map((c) => c.trim());

  const out: ReactNode[] = [];
  const lines = text.trim().split("\n");
  for (let i = 0; i < lines.length; ) {
    const line = lines[i];
    const key = i;
    /** Take the following lines while they start with `mark`. */
    const take = (mark: RegExp) => {
      const got: string[] = [];
      while (i < lines.length && mark.test(lines[i])) got.push(lines[i++].replace(mark, ""));
      return got;
    };
    if (!line.trim()) i++;
    else if (line.startsWith("## ")) {
      const title = line.slice(3);
      out.push(
        <h2 key={key} id={slugOf(title)}>
          <a href={`#${slugOf(title)}`}>{title}</a>
        </h2>,
      );
      i++;
    } else if (line.startsWith("{{")) {
      out.push(<div key={key} className="widget">{widget(line.slice(2, -2))}</div>);
      i++;
    } else if (line.startsWith("```")) {
      const code: string[] = [];
      for (i++; !lines[i].startsWith("```"); i++) code.push(lines[i]);
      i++;
      out.push(<Code key={key} text={code.join("\n")} />);
    } else if (line.startsWith("|")) {
      const [head, , ...rows] = take(/^(?=\|)/).map(cells);
      out.push(<Table key={key} head={head} rows={rows.map((r) => r.map((c) => <>{inline(c)}</>))} />);
    } else if (line.startsWith("> ")) out.push(<aside key={key}>{inline(take(/^> /).join(" "))}</aside>);
    else if (line.startsWith("- ")) out.push(<ul key={key}>{take(/^- /).map((t, n) => <li key={n}>{inline(t)}</li>)}</ul>);
    else if (/^\d+\. /.test(line)) out.push(<ol key={key}>{take(/^\d+\. /).map((t, n) => <li key={n}>{inline(t)}</li>)}</ol>);
    else {
      out.push(<p key={key}>{inline(line)}</p>);
      i++;
    }
  }
  return <>{out}</>;
}

function Code({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="code">
      <button
        onClick={() => {
          navigator.clipboard.writeText(text).then(() => setCopied(true));
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
      <pre>
        {text.split("\n").map((l, i) => {
          const at = l.search(/(^|\s)(#|\/\/) /); // comments are dimmer
          return (
            <span key={i}>
              {at < 0 ? l : l.slice(0, at)}
              {at >= 0 && <em>{l.slice(at)}</em>}
              {"\n"}
            </span>
          );
        })}
      </pre>
    </div>
  );
}

export function Table({ head, rows }: { head: ReactNode[]; rows: ReactNode[][] }) {
  return (
    <div className="docs-table">
      <table>
        <thead>
          <tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
