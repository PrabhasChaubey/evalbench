// /runs/[id]: the run page. The interactive part (RunView) reads the run id with useParams,
// which is only known per request. With cacheComponents, that read must sit inside <Suspense>
// so Next.js can prerender the fallback and stream the real page in.

import { Suspense } from "react";
import RunView from "./RunView";

export default function RunPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-16 font-sans">
          <p className="text-zinc-600 dark:text-zinc-400">Loading run...</p>
        </main>
      }
    >
      <RunView />
    </Suspense>
  );
}
