import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "OAuth App Guides: how hard is it to ship OAuth for this app?",
  description:
    "Ready-to-use guides for registering and getting approval for OAuth apps, with difficulty, timelines, blockers and evidence for every claim. Plus a live agent for any app.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <nav className="nav no-print">
          <a href="/" className="brand">
            <span className="logo">⚿</span> OAuth App Guides
          </a>
          <div className="nav-links">
            <a href="/">Library</a>
            <a href="/about">How it works</a>
          </div>
        </nav>
        <main>{children}</main>
        <footer className="footer no-print">
          Guides show what's documented (📄), what we tested (✅) and what's uncertain (❓). Provider rules change, so
          check the &ldquo;last checked&rdquo; date.
        </footer>
      </body>
    </html>
  );
}
