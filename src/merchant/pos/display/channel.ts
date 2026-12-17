// What the till tells the customer's screen (pos.customer_display). Both are windows of the same browser, so it goes
// through a BroadcastChannel: no server, and it works without a connection. Only what the customer may see is in it.
import type { PayChoiceShown } from "./shown";

export type DisplayLine = { key: string; name: string; qty: string; price: number; total: number; off: number };
export type DisplayState = {
  mode: "idle" | "cart" | "pay" | "done";
  shop: { name: string; logo: string | null };
  /** digits as the till shows them */ digits: "en" | "bn";
  lines: DisplayLine[]; subtotal: number; discount: number; offers: { name: string; amount: number }[]; total: number;
  /** chosen at payment: where to send the money */ pay: PayChoiceShown[];
  /** cash to give back */ change: number; /** the last sale */ invoice?: string;
  slides: string[];
};
type Message = { type: "state"; state: DisplayState } | { type: "hello" } | { type: "bye" };

const nameOf = (shop: string, register: string) => `devengine_display:${shop}:${register}`;
export const hasChannel = () => typeof BroadcastChannel !== "undefined";

/** The till's end: sends every change, and all of it again when a screen opens. */
export class DisplaySender {
  private readonly ch: BroadcastChannel;
  private last: DisplayState | null = null;
  constructor(shop: string, register: string) {
    this.ch = new BroadcastChannel(nameOf(shop, register));
    this.ch.onmessage = (e: MessageEvent<Message>) => { if (e.data?.type === "hello" && this.last) this.post(this.last); };
  }
  send(state: DisplayState) {
    this.last = state;
    this.post(state);
  }
  private post(state: DisplayState) { this.ch.postMessage({ type: "state", state } satisfies Message); }
  close() {
    this.ch.postMessage({ type: "bye" } satisfies Message);
    this.ch.close();
  }
}
/** The screen's end. `on(null)`: the till was closed. Returns how to stop. */
export function listenDisplay(shop: string, register: string, on: (s: DisplayState | null) => void): () => void {
  const ch = new BroadcastChannel(nameOf(shop, register));
  ch.onmessage = (e: MessageEvent<Message>) => { if (e.data?.type === "state") on(e.data.state); else if (e.data?.type === "bye") on(null); };
  ch.postMessage({ type: "hello" } satisfies Message);
  return () => ch.close();
}
