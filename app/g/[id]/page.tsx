import { notFound } from "next/navigation";
import { loadGuide } from "@/lib/store";
import GuideView from "@/components/GuideView";

export const dynamic = "force-dynamic";

export default async function SavedGuide({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const guide = await loadGuide(id).catch(() => undefined);
  if (!guide) notFound();
  return (
    <>
      <GuideView guide={guide} />
      <p className="regen no-print">
        <a href={`/generate?app=${encodeURIComponent(guide.app)}&fresh=1`}>Regenerate with fresh research</a>
      </p>
    </>
  );
}
