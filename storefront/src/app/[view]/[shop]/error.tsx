"use client";
// The backend didn't answer and there is no kept page to show.
export default function Broken({ reset }: { reset: () => void }) {
  return <main className="grid min-h-dvh place-items-center p-6 text-center"><div><h1 className="text-xl font-bold">Back in a moment · একটু পরে আবার দেখুন</h1><p className="mt-2 text-neutral-600">The shop didn&apos;t load.</p><button className="mt-4 font-semibold underline" onClick={reset}>Try again · আবার চেষ্টা</button></div></main>;
}
