import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { CURATED, getCurated } from "@/lib/guides";
import GuideView from "@/components/GuideView";

export function generateStaticParams() {
  return CURATED.map((g) => ({ slug: g.slug }));
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const g = getCurated(slug);
  return g ? { title: `${g.app} OAuth app setup & approval guide`, description: g.summary } : {};
}

export default async function GuidePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const guide = getCurated(slug);
  if (!guide) notFound();
  return (
    <>
      <GuideView guide={guide} />
      <p className="regen no-print">
        Want a fresh take? <a href={`/generate?app=${encodeURIComponent(guide.app)}&fresh=1`}>Have the agent research {guide.app} live</a> and compare it with this curated guide.
      </p>
    </>
  );
}
