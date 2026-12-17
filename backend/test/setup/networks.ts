import { createServer } from "node:http";
import type { AddressInfo } from "node:net";

export type Call = { method: string; path: string; headers: Record<string, string | string[] | undefined>; body: any };
/** Plays Meta's Graph API (WhatsApp, Conversions API), TikTok's Events API and a small courier. */
export async function fakeNetworks() {
  const state = { seen: [] as Call[], /** Meta refuses with this */ metaError: null as null | { status: number; code: number; message: string }, /** an event with this id is refused */ badEvent: "", tiktokCode: 0, next: 1, history: { done: 8, back: 2 } as object, historyMs: 0 };
  const server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => parts.push(c)).on("end", () => {
      const text = Buffer.concat(parts).toString("utf8"), path = req.url!, body = text ? JSON.parse(text) : undefined;
      state.seen.push({ method: req.method!, path, headers: req.headers, body });
      const send = (status: number, json: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(json)); };
      if (path.startsWith("/open_api/")) return send(200, { code: state.tiktokCode, message: state.tiktokCode ? "Pixel not found" : "OK" });
      if (path.startsWith("/history/")) return void setTimeout(() => send(200, state.history), state.historyMs);
      if (path === "/me") return send(200, { ok: true });
      if (state.metaError) return send(state.metaError.status, { error: { message: state.metaError.message, code: state.metaError.code } });
      if (path.endsWith("/events")) return state.badEvent && body.data.some((e: any) => e.event_id === state.badEvent) ? send(400, { error: { message: "Invalid parameter", code: 100 } }) : send(200, { events_received: body.data.length });
      if (path.endsWith("/messages")) return send(200, { messaging_product: "whatsapp", messages: [{ id: `wamid.${state.next++}` }] });
      return send(200, { display_phone_number: "+880 1711-000000", verified_name: "Shop" });
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return { state, base: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}
