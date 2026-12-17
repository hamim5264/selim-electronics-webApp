import { lookup } from "node:dns";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { Inject, Injectable } from "@nestjs/common";
import type { CourierRequest } from "@devengine/core/couriers/definition";
import { ENV, type Env } from "../../config/env.js";

const TIMEOUT_MS = 20_000;
const MAX_BYTES = 1_000_000;

/** `sent`: the courier may have received the request, so nobody knows what came of it. */
export class NoAnswer extends Error {
  constructor(message: string, readonly sent: boolean) {
    super(message);
  }
}
export type Answer = { status: number; body: string; json: unknown; ms: number };

/** Addresses inside our own network or machine: a courier is never there. */
const INSIDE = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) INSIDE.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 128], ["::1", 128], ["64:ff9b::", 96], ["2001:db8::", 32], ["2002::", 16], ["fc00::", 7], ["fe80::", 10], ["ff00::", 8]] as const) INSIDE.addSubnet(net, bits, "ipv6");
export function isInside(ip: string): boolean {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (mapped) return INSIDE.check(mapped, "ipv4");
  if (/^::ffff:/i.test(ip)) return true; // the same written in hex
  return INSIDE.check(ip, isIP(ip) === 6 ? "ipv6" : "ipv4");
}
/** Resolves a name and refuses addresses inside: the check and the connection use the same answer, so it can't change in between. */
const safeLookup: LookupFunction = (host, options, done) => {
  lookup(host, { ...options, all: true }, (err, found) => {
    if (err) return done(err, "", 4);
    if (!found.length || found.some((a) => isInside(a.address))) return done(Object.assign(new Error("This address isn't on the public internet."), { code: "EINSIDE" }), "", 4);
    if (options.all) return done(null, found);
    done(null, found[0].address, found[0].family);
  });
};

/**
 * Sends one request of a courier definition. Definitions are typed in by people, so this only goes to public https
 * addresses, follows no redirects, and gives up on slow or endless answers.
 */
@Injectable()
export class CourierHttp {
  constructor(@Inject(ENV) private readonly env: Env) {}

  send(r: CourierRequest): Promise<Answer> {
    const url = new URL(r.url), started = Date.now();
    const local = this.env.COURIER_ALLOW_LOCAL && url.protocol === "http:" && (url.hostname === "127.0.0.1" || url.hostname === "localhost");
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (!local && (url.protocol !== "https:" || (isIP(host) && isInside(host)))) return Promise.reject(new NoAnswer("This address can't be used: it must be a public https address.", false));
    return new Promise((resolve, reject) => {
      let sent = false, over = false;
      const end = (fn: () => void) => { if (!over) { over = true; clearTimeout(timer); fn(); } };
      const req = (local ? httpRequest : httpsRequest)(url, {
        method: r.method, agent: false, ...(local ? {} : { lookup: safeLookup }),
        headers: { "User-Agent": "DevEngine/1.0", ...r.headers, ...(r.body === undefined ? {} : { "Content-Length": Buffer.byteLength(r.body) }) },
      });
      const timer = setTimeout(() => end(() => { req.destroy(); reject(new NoAnswer("The courier didn't answer in time.", sent)); }), TIMEOUT_MS);
      req.on("socket", (s) => s.once(local ? "connect" : "secureConnect", () => (sent = true)));
      req.on("error", (e: NodeJS.ErrnoException) => end(() => reject(new NoAnswer(e.code === "EINSIDE" ? e.message : "The courier can't be reached right now.", sent))));
      req.on("response", (res) => {
        const parts: Buffer[] = [];
        let size = 0;
        res.on("data", (c: Buffer) => {
          size += c.length;
          if (size > MAX_BYTES) end(() => { req.destroy(); reject(new NoAnswer("The courier's answer is too long.", true)); });
          else parts.push(c);
        });
        res.on("error", () => end(() => reject(new NoAnswer("The connection to the courier broke.", true))));
        res.on("end", () => end(() => {
          const body = Buffer.concat(parts).toString("utf8");
          let json: unknown;
          try { json = JSON.parse(body); } catch { json = undefined; }
          resolve({ status: res.statusCode ?? 0, body, json, ms: Date.now() - started });
        }));
      });
      req.end(r.body);
    });
  }
}
