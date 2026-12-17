import { getInfo, getSitemap } from "../../../../lib/api";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** There is nothing to make before somebody asks: every shop has its own. */
export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ shop: string }> }) {
  const { shop } = await params, info = await getInfo(shop);
  if (info?.status !== "live") return new Response("Not found", { status: 404 });
  const m = await getSitemap(shop);
  const one = (path: string, at?: string) => { const u = `${info.url}${path}`; return `<url><loc>${esc(u)}</loc>${at ? `<lastmod>${at}</lastmod>` : ""}<xhtml:link rel="alternate" hreflang="bn" href="${esc(`${u}?lang=bn`)}"/><xhtml:link rel="alternate" hreflang="en" href="${esc(u)}"/></url>`; };
  const urls = [one(""), one("/products"), ...(m?.categories ?? []).map(c => one(`/c/${c}`)), ...(m?.products ?? []).map(p => one(`/p/${encodeURIComponent(p.slug)}`, p.at)), ...(m?.pages ?? []).map(p => one(`/pages/${p.slug}`, p.at)), ...(m?.policies ?? []).map(k => one(`/policies/${k}`))];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">${urls.join("")}</urlset>`, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=600" } });
}
