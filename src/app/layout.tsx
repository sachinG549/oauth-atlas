import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "OAuth Atlas: OAuth app setup and approval guides", template: "%s · OAuth Atlas" },
  description:
    "How hard is it to get an OAuth app approved? Difficulty, time including review waits, requirements, and which steps an agent can do, with evidence for every claim.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="sr-only focusable">
          Skip to content
        </a>
        <header className="site-head">
          <Link href="/" className="brand">
            OAuth Atlas
          </Link>
          <nav>
            <Link href="/#library">Library</Link>
            <Link href="/method">How it works</Link>
          </nav>
        </header>
        <main id="main">{children}</main>
        <footer className="site-foot">
          <p>
            Guides describe provider rules as found on the date shown on each guide. Providers change their review processes often:
            check the linked sources before you commit to a timeline.
          </p>
        </footer>
      </body>
    </html>
  );
}
