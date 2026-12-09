// Search over every section of the docs, in the browser.
import idl from "../chain/idl.json";
import { PAGES, pathOf, slugOf } from "./content";

export type Hit = { to: string; page: string; heading: string; text: string };

/** Markdown to plain words. */
const plain = (s: string) =>
  s
    .replace(/\{\{.*?\}\}|```\w*|^\|? ?-{3}.*$|^[>#-] |\*\*|`/gm, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\s*\|\s*/g, " · ")
    .replace(/(\s*·\s*){2,}/g, " · ")
    .replace(/\s+/g, " ")
    .replace(/^[\s·]+|[\s·]+$/g, "");

const SECTIONS: Hit[] = PAGES.flatMap((p) => {
  const [first, ...rest] = `\n${p.body}`.split(/\n## /);
  return [
    { to: pathOf(p), page: p.title, heading: "", text: plain(`${p.intro} ${first}`) },
    ...rest.map((part) => {
      const heading = part.slice(0, part.indexOf("\n"));
      return { to: `${pathOf(p)}#${slugOf(heading)}`, page: p.title, heading, text: plain(part.slice(heading.length)) };
    }),
  ];
}).concat(idl.errors.map((e) => ({ to: "/docs/errors#all-errors", page: "Errors", heading: e.name, text: `${e.code} · ${e.msg}` })));

/** Sections that contain every word, best first. */
export function search(query: string): Hit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return SECTIONS.map((s) => {
    const [page, heading, text] = [s.page.toLowerCase(), s.heading.toLowerCase(), s.text.toLowerCase()];
    let score = 0;
    for (const w of words) {
      const points = (page.includes(w) ? (s.heading ? 3 : 12) : 0) + (heading.includes(w) ? 8 : 0) + (text.includes(w) ? 1 : 0);
      if (!points) return { s, score: 0 };
      score += points;
    }
    return { s, score };
  })
    .filter((x) => x.score)
    .sort((a, b) => b.score - a.score)
    .slice(0, 12)
    .map(({ s }) => ({ ...s, text: around(s.text, words) }));
}

/** The part of the text around the first word found. */
function around(text: string, words: string[]) {
  const at = Math.min(...words.map((w) => text.toLowerCase().indexOf(w)).filter((i) => i >= 0), text.length);
  const from = at < 60 || at === text.length ? 0 : text.indexOf(" ", at - 45) + 1;
  return (from ? "…" : "") + text.slice(from, from + 130) + (text.length > from + 130 ? "…" : "");
}

/** Split `text` so the words that matched can be marked. */
export function marked(text: string, query: string) {
  const words = query.split(/\s+/).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  return words.length ? text.split(new RegExp(`(${words.join("|")})`, "i".concat("g"))) : [text];
}
