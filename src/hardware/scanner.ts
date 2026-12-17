// Barcode scanners type like a keyboard, only far faster than a person. This tells the two apart, for the way the
// scanner on this device is set up (POS devices → Barcode scanner).
import type { ScannerSetup } from "./device";

const MIN = 4;
export type Key = { key: string; at: number; repeat?: boolean };

export class ScanReader {
  private buf = "";
  private last = -Infinity;
  constructor(private readonly o: ScannerSetup) {}
  /** The scanned code as it was typed, when this key ended one. */
  key(k: Key): string | null {
    if (k.repeat) return null; // a key held down
    const end = k.key === "Enter" || k.key === "Tab";
    if (end) {
      const got = this.buf.length >= MIN && k.at - this.last < this.o.gapMs + 30 && (k.key === this.o.endKey || this.o.endKey === "none") ? this.buf : null;
      this.buf = "";
      return got;
    }
    if (k.key.length !== 1) return null;
    if (k.at - this.last > this.o.gapMs) this.buf = ""; // a person typing: start over
    this.buf += k.key;
    this.last = k.at;
    return null;
  }
  /** For scanners that send no end key: nothing came for a moment. */
  idle(): string | null {
    const got = this.o.endKey === "none" && this.buf.length >= MIN ? this.buf : null;
    this.buf = "";
    return got;
  }
}
/** Without the letters the scanner was told to put around every code. */
export function bareCode(code: string, o: Pick<ScannerSetup, "prefix" | "suffix">): string {
  let c = code;
  if (o.prefix && c.startsWith(o.prefix)) c = c.slice(o.prefix.length);
  if (o.suffix && c.endsWith(o.suffix)) c = c.slice(0, -o.suffix.length);
  return c.trim();
}

/** What one test scan tells: the code, the slowest pause between two letters, and which key ended it. */
export type ScanTest = { code: string; slowest: number; endKey: ScannerSetup["endKey"] };
export function readTest(keys: Key[]): ScanTest | null {
  const list = keys.filter(k => !k.repeat && (k.key.length === 1 || k.key === "Enter" || k.key === "Tab"));
  const stop = list.findIndex(k => k.key.length > 1), letters = stop < 0 ? list : list.slice(0, stop);
  if (letters.length < MIN) return null;
  const slowest = Math.max(...letters.slice(1).map((k, i) => k.at - letters[i].at));
  return { code: letters.map(k => k.key).join(""), slowest, endKey: stop < 0 ? "none" : (list[stop].key as "Enter" | "Tab") };
}
/** A pause that fits this scanner, but never so long that somebody typing looks like one. Null: typed by hand. */
export const gapFor = (t: ScanTest): number | null => (t.slowest > 120 ? null : Math.min(130, Math.max(50, Math.ceil(t.slowest * 1.4))));

// ── codes from the camera go to the same place a scanner's would ──
type Target = { current: (code: string) => void };
const targets: Target[] = [];
export const listen = (t: Target) => { targets.push(t); return () => { const i = targets.indexOf(t); if (i >= 0) targets.splice(i, 1); }; };
/** To the screen that asked last. False: nothing here takes a code now. */
export function giveCode(code: string): boolean {
  const t = targets[targets.length - 1];
  t?.current(code);
  return !!t;
}

let audio: AudioContext | null = null;
export function beep() {
  try {
    audio ??= new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = 1760;
    g.gain.value = 0.08;
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + 0.07);
  } catch { /* no sound here */ }
}
