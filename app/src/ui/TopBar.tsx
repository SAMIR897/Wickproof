// The bar on top of the trading page and the docs.
import type { ReactNode } from "react";
import { CLUSTER } from "../chain/config";
import { link } from "../lib/router";
import { Logo } from "./Logo";
import "./topbar.css";

export function TopBar({ page, children }: { page: "trade" | "docs"; children?: ReactNode }) {
  const item = (to: "trade" | "docs", text: string) => (
    <a className={page === to ? "on" : ""} href={`/${to}`} onClick={(e) => link(e, `/${to}`)}>
      {text}
    </a>
  );
  return (
    <header className="top">
      <a href="/" onClick={(e) => link(e, "/")} className="top-logo">
        <Logo size={26} />
        <b>Wickproof</b>
      </a>
      <span className="net">{CLUSTER === "devnet" ? "Devnet" : "Local"}</span>
      <nav>
        {item("trade", "Trade")}
        {item("docs", "Docs")}
      </nav>
      {children}
    </header>
  );
}
