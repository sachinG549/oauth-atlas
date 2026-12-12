import Link from "next/link";

export default function NotFound() {
  return (
    <section className="hero">
      <h1>No guide here yet</h1>
      <p className="lede">
        This app isn't in the library. <Link href="/">Search for it</Link> and an agent will research it for you.
      </p>
    </section>
  );
}
