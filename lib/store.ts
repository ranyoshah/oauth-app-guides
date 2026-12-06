import type { Guide } from "./types";

/**
 * Optional persistence for agent-generated guides, via Upstash Redis's REST API
 * (added from the Vercel Marketplace, which sets KV_REST_API_URL / KV_REST_API_TOKEN).
 * Without it, the app still works: share links carry the compressed guide in the URL hash.
 */
const URL_ = process.env.KV_REST_API_URL;
const TOKEN = process.env.KV_REST_API_TOKEN;
const TTL_SECONDS = 60 * 60 * 24 * 90; // keep generated guides for 90 days

export const storeEnabled = Boolean(URL_ && TOKEN);

async function cmd(args: (string | number)[]): Promise<unknown> {
  const res = await fetch(URL_!, {
    method: "POST",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(args),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`KV ${args[0]} failed: ${res.status}`);
  const data = (await res.json()) as { result?: unknown };
  return data.result;
}

export async function saveGuide(guide: Guide): Promise<string | undefined> {
  if (!storeEnabled) return undefined;
  const id = `${guide.slug}-${Math.random().toString(36).slice(2, 8)}`;
  await cmd(["SET", `guide:${id}`, JSON.stringify(guide), "EX", TTL_SECONDS]);
  await cmd(["SET", `latest:${guide.slug}`, id, "EX", TTL_SECONDS]);
  return id;
}

export async function loadGuide(id: string): Promise<Guide | undefined> {
  if (!storeEnabled) return undefined;
  const raw = await cmd(["GET", `guide:${id}`]);
  return typeof raw === "string" ? (JSON.parse(raw) as Guide) : undefined;
}

/** Most recent generated guide for an app, used to answer repeat requests instantly. */
export async function latestFor(slug: string): Promise<{ id: string; guide: Guide } | undefined> {
  if (!storeEnabled) return undefined;
  const id = await cmd(["GET", `latest:${slug}`]);
  if (typeof id !== "string") return undefined;
  const guide = await loadGuide(id);
  return guide ? { id, guide } : undefined;
}
