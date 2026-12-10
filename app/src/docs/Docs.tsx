// The documentation: menu on the left, the page, and its headings on the right. The text is in
// content.ts, the live parts in widgets.tsx, the search in search.ts.
import { useEffect, useMemo, useRef, useState } from "react";
import { navigate, useRoute } from "../lib/router";
import { TopBar } from "../ui/TopBar";
import { Markdown } from "./Markdown";
import { PAGES, pathOf, slugOf, type Page } from "./content";
import { marked, search } from "./search";
import { widget } from "./widgets";
import "../trade/forms.css";
import "./docs.css";

const GROUPS = [...new Set(PAGES.map((p) => p.group))];
const toHash = () => {
  const el = location.hash && document.getElementById(location.hash.slice(1));
  if (el) el.scrollIntoView();
};
function go(to: string) {
  navigate(to);
  requestAnimationFrame(() => requestAnimationFrame(toHash));
}
const click = (to: string, after?: () => void) => (e: React.MouseEvent) => {
  if (e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  go(to);
  after?.();
};

export default function Docs() {
  const path = useRoute().replace(/\/$/, "");
  const at = PAGES.findIndex((p) => pathOf(p) === path);
  const page = PAGES[at];
  const [searching, setSearching] = useState(false);
  const [menu, setMenu] = useState(false);
  const headings = useMemo(() => [...(page?.body ?? "").matchAll(/^## (.+)$/gm)].map((m) => m[1]), [page]);
  const here = useHeading(headings);

  useEffect(() => {
    document.title = `${page?.title ?? "Not found"} · Wickproof docs`;
    toHash();
  }, [page]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).matches?.("input, textarea");
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !typing)) {
        e.preventDefault();
        setSearching(true);
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  return (
    <div className="docs">
      <TopBar page="docs">
        <button className="search-button" onClick={() => setSearching(true)}>
          <Glass />
          <span>Search the docs</span>
          <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}</kbd>
        </button>
      </TopBar>

      <button className="menu-button" aria-expanded={menu} onClick={() => setMenu(!menu)}>
        {page ? `${page.group}: ${page.title}` : "All pages"}
        <i />
      </button>

      <div className="docs-in">
        <nav className={`docs-menu ${menu ? "open" : ""}`} aria-label="Docs pages">
          {GROUPS.map((g) => (
            <div key={g}>
              <b>{g}</b>
              {PAGES.filter((p) => p.group === g).map((p) => (
                <a key={p.slug} href={pathOf(p)} className={p === page ? "on" : ""} aria-current={p === page ? "page" : undefined} onClick={click(pathOf(p), () => setMenu(false))}>
                  {p.title}
                </a>
              ))}
            </div>
          ))}
        </nav>

        <main className="docs-text" key={path}>
          {page ? (
            <>
              <h1>{page.slug ? page.title : "Wickproof docs"}</h1>
              <p className="lead">{page.intro}</p>
              <Markdown text={page.body} widget={(name) => widget(name, go)} go={go} />
              <footer className="near">
                <Near page={PAGES[at - 1]} label="Back" />
                <Near page={PAGES[at + 1]} label="Next" />
              </footer>
            </>
          ) : (
            <>
              <h1>Page not found</h1>
              <p className="lead">This page doesn't exist. Use the menu or the search.</p>
            </>
          )}
        </main>

        <nav className="docs-toc" aria-label="On this page">
          {headings.length > 1 && (
            <>
              <b>On this page</b>
              {headings.map((h) => (
                <a key={h} href={`#${slugOf(h)}`} className={here === h ? "on" : ""}>
                  {h}
                </a>
              ))}
            </>
          )}
        </nav>
      </div>
      {searching && <Search onClose={() => setSearching(false)} />}
    </div>
  );
}

function Near({ page, label }: { page?: Page; label: string }) {
  if (!page) return <span />;
  return (
    <a href={pathOf(page)} onClick={click(pathOf(page))}>
      <span>{label}</span>
      <b>{page.title}</b>
    </a>
  );
}

/** The heading that is being read: the last one above the upper third of the screen. */
function useHeading(headings: string[]) {
  const [here, setHere] = useState("");
  useEffect(() => {
    const update = () => {
      const end = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
      const above = headings.filter((h) => (document.getElementById(slugOf(h))?.getBoundingClientRect().top ?? 1e9) < innerHeight * 0.3);
      setHere((end && scrollY > 0 ? headings.at(-1) : above.at(-1)) ?? headings[0] ?? "");
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [headings]);
  return here;
}

const Glass = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden>
    <circle cx="7" cy="7" r="4.6" />
    <path d="m10.6 10.6 3.2 3.2" />
  </svg>
);

const START = ["Liquidation", "Orders", "Wallet and money", "Program reference"].map((t) => PAGES.find((p) => p.title === t)!);

function Search({ onClose }: { onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState(0);
  const hits = useMemo(() => (query.trim() ? search(query) : START.map((p) => ({ to: pathOf(p), page: p.title, heading: "", text: p.intro }))), [query]);
  useEffect(() => void dialog.current!.showModal(), []);
  useEffect(() => void list.current?.querySelector(".on")?.scrollIntoView({ block: "nearest" }), [picked]);
  const open = (to: string) => {
    onClose();
    go(to);
  };
  const mark = (text: string) => marked(text, query.trim()).map((t, i) => (i % 2 ? <mark key={i}>{t}</mark> : t));

  return (
    <dialog ref={dialog} className="search" aria-label="Search the docs" onClose={onClose} onClick={(e) => e.target === dialog.current && onClose()}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (hits[picked]) open(hits[picked].to);
        }}
      >
        <Glass />
        <input
          autoFocus
          value={query}
          placeholder="Search the docs"
          aria-label="Search"
          onChange={(e) => (setQuery(e.target.value), setPicked(0))}
          onKeyDown={(e) => {
            const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
            if (!step || !hits.length) return;
            e.preventDefault();
            setPicked((picked + step + hits.length) % hits.length);
          }}
        />
        <button type="button" onClick={onClose}>
          esc
        </button>
      </form>
      <div className="hits" ref={list}>
        {hits.map((h, i) => (
          <a key={h.to + h.heading} href={h.to} className={i === picked ? "on" : ""} onMouseMove={() => setPicked(i)} onClick={(e) => (e.preventDefault(), open(h.to))}>
            <b>
              {mark(h.page)}
              {h.heading && <span> › {mark(h.heading)}</span>}
            </b>
            <small>{mark(h.text)}</small>
          </a>
        ))}
        {!hits.length && <p>Nothing found for “{query}”. Try one word, like “margin”.</p>}
      </div>
    </dialog>
  );
}
