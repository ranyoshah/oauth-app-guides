import { Suspense } from "react";
import Generator from "./Generator";

export const metadata = { title: "Generating guide… · OAuth App Guides" };

export default function GeneratePage() {
  return (
    <Suspense fallback={null}>
      <Generator />
    </Suspense>
  );
}
