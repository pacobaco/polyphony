import Link from "next/link";
import { ScholaButton } from "./ScholaButton";

export function SiteHeader() {
  return (
    <div className="site-bar">
      <Link href="/" className="site-brand" aria-label="Polyphony home">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/emblem.webp" alt="" width={44} height={44} className="site-emblem" />
        <span className="site-wordmark">Polyphony</span>
      </Link>
      <span style={{ display: "flex", alignItems: "center", gap: "0.9rem" }}>
        <style>{"@media (max-width: 560px) { .site-bar .site-credit { display: none; } }"}</style>
        <ScholaButton />
        <a className="site-credit" href="https://sagadoglabs.com" rel="noopener">
          by Saga Dog Labs
        </a>
      </span>
    </div>
  );
}
