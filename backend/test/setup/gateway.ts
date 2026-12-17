import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { newId } from "../../src/common/ids.js";

type Pay = { tranId: string; amount: string; ipn: string; success: string; fail: string; cancel: string; phone: string; valId?: string; status?: string; risk?: string; card?: string; currency?: string; paidAmount?: string };

/** Plays the part of SSLCommerz: payment pages, its validation API, and whatever a shop's customer does on the page. */
export async function fakeGateway(port = 0) {
  const state = { store: { id: "shop_test", pass: "gateway-pass-123" }, mode: "ok" as "ok" | "down" | "refuse", pays: new Map<string, Pay>(), asked: 0 };
  const server = createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (c: Buffer) => parts.push(c)).on("end", () => {
      const u = new URL(req.url!, "http://x"), form = Object.fromEntries(new URLSearchParams(Buffer.concat(parts).toString("utf8")));
      const send = (json: unknown, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(json)); };
      if (state.mode === "down") return send({}, 503);
      const q = { ...Object.fromEntries(u.searchParams), ...form }, known = q.store_id === state.store.id && q.store_passwd === state.store.pass;
      if (u.pathname === "/gwprocess/v4/api.php") {
        if (!known || state.mode === "refuse") return send({ status: "FAILED", failedreason: "Store Credential Error Or Store is De-active" });
        state.pays.set(form.tran_id, { tranId: form.tran_id, amount: form.total_amount, ipn: form.ipn_url, success: form.success_url, fail: form.fail_url, cancel: form.cancel_url, phone: form.cus_phone });
        return send({ status: "SUCCESS", GatewayPageURL: `http://${req.headers.host}/pay/${form.tran_id}` });
      }
      const one = (p: Pay) => ({ status: p.status ?? "VALID", tran_id: p.tranId, val_id: p.valId, amount: p.paidAmount ?? p.amount, store_amount: "0", currency: p.currency ?? "BDT", bank_tran_id: `BANK-${p.valId}`, card_type: p.card ?? "BKASH-BKash", risk_level: p.risk ?? "0", risk_title: "Safe" });
      if (u.pathname.endsWith("/validationserverAPI.php")) {
        state.asked++;
        if (!known) return send({ status: "INVALID_TRANSACTION", APIConnect: "INVALID_REQUEST" });
        const p = [...state.pays.values()].find((x) => x.valId === q.val_id);
        return send(p ? { ...one(p), APIConnect: "DONE" } : { status: "INVALID_TRANSACTION", APIConnect: "DONE" });
      }
      if (u.pathname.endsWith("/merchantTransIDvalidationAPI.php")) {
        if (!known) return send({ APIConnect: "INVALID_REQUEST" });
        const p = state.pays.get(q.tran_id);
        return send({ APIConnect: "DONE", no_of_trans_found: p?.valId ? 1 : 0, element: p?.valId ? [one(p)] : [] });
      }
      const page = /^\/pay\/(\w+)(?:\/(success|fail|cancel))?$/.exec(u.pathname), p = page && state.pays.get(page[1]);
      if (p && !page[2]) {
        res.writeHead(200, { "content-type": "text/html" });
        return res.end(`<meta name=viewport content="width=device-width"><h1>Fake payment of Tk ${p.amount}</h1>${["success", "fail", "cancel"].map((x) => `<form method=post action="/pay/${p.tranId}/${x}"><button>${x}</button></form>`).join("")}`);
      }
      if (p && page[2]) {
        if (page[2] === "success") pay(p.tranId);
        const to = p[page[2] as "success"];
        res.writeHead(200, { "content-type": "text/html" });
        return res.end(`<form id=f method=post action="${to}"><input name=tran_id value="${p.tranId}"><input name=val_id value="${p.valId ?? ""}"></form><script>f.submit()</script>`);
      }
      send({}, 404);
    });
  });
  await new Promise<void>((r) => server.listen(port, "127.0.0.1", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  /** The customer pays (the money is taken), nobody has told the shop yet. */
  function pay(tranId: string, more: Partial<Pay> = {}): Pay {
    const p = state.pays.get(tranId)!;
    return Object.assign(p, { valId: `val${newId().slice(-12)}` }, more);
  }
  return { state, base, pay, tranOf: (url: string) => url.split("/").at(-1)!, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}
