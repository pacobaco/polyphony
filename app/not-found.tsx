import Link from "next/link";
export default function NotFound() {
  return (
    <main className="home">
      <h1>Rest.</h1>
      <p className="lede">That page isn’t in the part books. <Link href="/">Back to the pieces</Link>.</p>
    </main>
  );
}
