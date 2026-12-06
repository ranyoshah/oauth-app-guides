"use client";

import { useEffect, useState } from "react";
import { decompressFromEncodedURIComponent } from "lz-string";
import type { Guide } from "@/lib/types";
import GuideView from "@/components/GuideView";

/** Share links without a database: the whole guide is compressed into the URL hash. */
export default function HashGuide() {
  const [guide, setGuide] = useState<Guide | null>(null);
  const [bad, setBad] = useState(false);

  useEffect(() => {
    try {
      const json = decompressFromEncodedURIComponent(window.location.hash.slice(1));
      if (!json) throw new Error("empty");
      setGuide(JSON.parse(json) as Guide);
    } catch {
      setBad(true);
    }
  }, []);

  if (bad) return <p>This share link is incomplete or damaged. Ask the sender to copy it again.</p>;
  if (!guide) return null;
  return <GuideView guide={guide} />;
}
