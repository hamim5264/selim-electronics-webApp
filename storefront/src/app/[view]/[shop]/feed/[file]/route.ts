import { getFeed } from "../../../../../lib/api";

/** The shop's products for Google Merchant Center and Facebook's catalogue, at an address that stays the same. */
const FILES: Record<string, { kind: "xml" | "csv"; type: string }> = { "google.xml": { kind: "xml", type: "application/xml; charset=utf-8" }, "facebook.csv": { kind: "csv", type: "text/csv; charset=utf-8" } };
export const dynamic = "force-dynamic";
export async function GET(_: Request, { params }: { params: Promise<{ shop: string; file: string }> }) {
  const { shop, file } = await params, f = FILES[file], got = f && /^[a-z0-9-]{1,60}$/.test(shop) ? await getFeed(shop, f.kind) : null;
  if (!got?.ok) return new Response("Not found", { status: got && got.status !== 404 ? 503 : 404 });
  return new Response(await got.text(), { headers: { "content-type": f.type, "cache-control": "public, max-age=900" } });
}
