import { getInfo } from "../../../../lib/api";

/** There is nothing to make before somebody asks: every shop has its own. */
export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ shop: string }> }) {
  const info = await getInfo((await params).shop), live = info?.status === "live";
  const body = live ? `User-agent: *\nDisallow: /cart\nDisallow: /checkout\nDisallow: /account\nDisallow: /order/\nDisallow: /api/\n\nSitemap: ${info.url}/sitemap.xml\n` : "User-agent: *\nDisallow: /\n";
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=600" } });
}
