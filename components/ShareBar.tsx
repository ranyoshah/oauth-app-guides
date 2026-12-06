"use client";

import { useState } from "react";
import type { Guide } from "@/lib/types";
import { guideToMarkdown } from "@/lib/markdown";

export default function ShareBar({ guide, shareUrl }: { guide: Guide; shareUrl?: string }) {
  const [copied, setCopied] = useState<string | null>(null);

  const link = () => shareUrl ?? (typeof window !== "undefined" ? window.location.href : "");

  async function copy(kind: "link" | "md") {
    const text = kind === "link" ? link() : guideToMarkdown(guide, link());
    try {
      await navigator.clipboard.writeText(text);
      setCopied(kind);
      setTimeout(() => setCopied(null), 1800);
    } catch {
      window.prompt("Copy this:", text);
    }
  }

  return (
    <div className="sharebar no-print">
      <button onClick={() => copy("link")}>{copied === "link" ? "Link copied ✓" : "🔗 Copy share link"}</button>
      <button onClick={() => copy("md")}>{copied === "md" ? "Markdown copied ✓" : "📋 Copy as Markdown"}</button>
      <button onClick={() => window.print()}>🖨️ Print / PDF</button>
    </div>
  );
}
