import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { PIECES, getPiece } from "@/lib/pieces";
import { Trainer } from "@/components/Trainer";

export function generateStaticParams() {
  return PIECES.map((p) => ({ id: p.id }));
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const p = getPiece(id);
  if (!p) return {};
  return { title: `${p.title} — ${p.composer} · Polyphony`, description: `Learn your part in ${p.title} (${p.composer}), phrase by phrase.` };
}

export default async function PiecePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const meta = getPiece(id);
  if (!meta) notFound();
  return (
    <main className="piece">
      <header className="mast">
        <p className="kicker"><Link href="/">← All pieces</Link> · {meta.era}</p>
        <h1>{meta.title}</h1>
        <p className="lede">{meta.composer} · {meta.dates}</p>
      </header>
      <Trainer meta={meta} />
      <p className="credit">
        Edition: {meta.edition}. Source: <a href={meta.sourceUrl} rel="noopener">{meta.source}</a>. License:{" "}
        {meta.licenseUrl ? <a href={meta.licenseUrl} rel="noopener">{meta.license}</a> : meta.license}.
      </p>
    </main>
  );
}
