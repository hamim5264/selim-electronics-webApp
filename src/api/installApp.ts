// The web app on a home screen or a desktop: which name and icon it gets (the shop's own), and the browser's own
// "install" question, kept until somebody presses our button.
import { useSyncExternalStore } from "react";
import { API_BASE, apiOn } from "./config";

type InstallQuestion = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
export type Device = "android" | "iphone" | "computer";

const BASE = import.meta.env.BASE_URL.startsWith("/") ? import.meta.env.BASE_URL : "/";
const LAST = "devengine_last_shop";
let question: InstallQuestion | null = null, installed = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach(l => l());

const standalone = () => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true);

export const deviceOf = (agent: string, touch: number): Device =>
  /iphone|ipad|ipod/i.test(agent) || (/macintosh/i.test(agent) && touch > 1) ? "iphone" : /android/i.test(agent) ? "android" : "computer";
export const thisDevice = (): Device => deviceOf(navigator.userAgent, navigator.maxTouchPoints ?? 0);

/** Called once when the page starts: the browser asks early, long before anybody looks for the button. */
export function watchInstall() {
  installed = !!standalone();
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); question = e as InstallQuestion; tell(); });
  window.addEventListener("appinstalled", () => { question = null; installed = true; tell(); });
}

type Install = { /** this is the installed app, or it was installed just now */ installed: boolean; /** the browser can ask right away */ ready: boolean };
let view: Install = { installed: false, ready: false };
const read = () => { const next = { installed, ready: !!question }; if (next.installed !== view.installed || next.ready !== view.ready) view = next; return view; };
export const useInstall = (): Install => useSyncExternalStore(l => { listeners.add(l); return () => void listeners.delete(l); }, read);

/** Shows the browser's own question. True: they said yes. */
export async function askInstall(): Promise<boolean> {
  const q = question;
  if (!q) return false;
  question = null; // a question can be asked once
  tell();
  await q.prompt();
  return (await q.userChoice).outcome === "accepted";
}

const link = (rel: string) => document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`) ?? document.head.appendChild(Object.assign(document.createElement("link"), { rel }));
const point = (rel: string, href: string) => { const el = link(rel); if (el.getAttribute("href") !== href) el.setAttribute("href", href); };

/**
 * What would be installed from this page: the shop, the platform's sign-in, or nothing (a shop's website is for its
 * customers). Asked again on every change of page.
 */
export function offerApp(what: { shop: string } | "platform" | null) {
  if (!apiOn("auth")) return;
  if (what === null) return void document.querySelector('link[rel="manifest"]')?.remove();
  const at = `${API_BASE}${what === "platform" ? "" : `/shops/${encodeURIComponent(what.shop)}`}`, base = `base=${encodeURIComponent(BASE)}`;
  point("manifest", `${at}/app.webmanifest?${base}`);
  point("apple-touch-icon", `${at}/app-icon/180?${base}`);
}

export const rememberShop = (slug: string) => { try { localStorage.setItem(LAST, slug); } catch { /* private window */ } };
export const lastShop = (): string | undefined => { try { return localStorage.getItem(LAST) ?? undefined; } catch { return undefined; } };
