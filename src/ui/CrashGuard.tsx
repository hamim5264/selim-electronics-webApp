import { Component, type ReactNode } from "react";
import { reportCrash } from "../api/problems";

/** A screen that breaks shows this instead of an empty page, and DevEngine is told (API mode). */
export default class CrashGuard extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  componentDidCatch(error: unknown) {
    reportCrash(error);
  }
  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main role="alert" className="flex min-h-[100dvh] flex-col items-center justify-center gap-3 bg-white p-6 text-center text-black">
        <h1 className="text-[22px] font-bold">This page stopped working</h1>
        <p className="max-w-sm text-[14px] leading-relaxed text-neutral-600">Load it again to go on. What you saved is safe.<br />আবার লোড করুন। আপনার সেভ করা তথ্য ঠিক আছে।</p>
        <button onClick={() => window.location.reload()} className="mt-2 h-11 rounded-xl bg-black px-5 text-[14px] font-semibold text-white">Load again</button>
      </main>
    );
  }
}
