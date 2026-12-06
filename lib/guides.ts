import type { Guide } from "./types";
import github from "@/data/guides/github.json";
import slack from "@/data/guides/slack.json";
import notion from "@/data/guides/notion.json";
import hubspot from "@/data/guides/hubspot.json";
import gmail from "@/data/guides/gmail.json";
import linkedin from "@/data/guides/linkedin.json";

/** Curated library, ordered from easiest to hardest so the range is obvious. */
export const CURATED: Guide[] = [github, notion, slack, hubspot, gmail, linkedin] as Guide[];

export function getCurated(slug: string): Guide | undefined {
  return CURATED.find((g) => g.slug === slug);
}

/** Loose match so "Google Mail", "gmail.com" or "Slack API" find a curated guide. */
const ALIASES: Record<string, string> = {
  github: "github",
  "github.com": "github",
  slack: "slack",
  "slack.com": "slack",
  notion: "notion",
  "notion.so": "notion",
  "notion.com": "notion",
  hubspot: "hubspot",
  "hubspot.com": "hubspot",
  gmail: "gmail",
  "google mail": "gmail",
  "gmail.com": "gmail",
  "mail.google.com": "gmail",
  linkedin: "linkedin",
  "linkedin.com": "linkedin",
};

export function normalizeQuery(q: string): string {
  return q
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "")
    .replace(/\s+(api|oauth|app|integration)$/, "")
    .trim();
}

export function matchCurated(q: string): Guide | undefined {
  const key = normalizeQuery(q);
  const slug = ALIASES[key];
  return slug ? getCurated(slug) : undefined;
}

export function slugify(s: string): string {
  return (
    normalizeQuery(s)
      .replace(/\.[a-z]{2,}$/, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "app"
  );
}
