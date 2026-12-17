// The backend says: this shop changed its website. The next visitor gets fresh pages.
import { revalidateTag } from "next/cache";
import { timingSafeEqual } from "node:crypto";
import { shopTag } from "../../../lib/api";

const KEY = process.env.STOREFRONT_KEY ?? "";
export async function POST(req: Request) {
  const given = Buffer.from(req.headers.get("x-storefront-key") ?? ""), want = Buffer.from(KEY);
  if (KEY ? given.length !== want.length || !timingSafeEqual(given, want) : process.env.NODE_ENV === "production" && process.env.STORE_DOMAIN && process.env.STORE_DOMAIN !== "localhost") return new Response(null, { status: 403 });
  const { slug } = (await req.json().catch(() => ({}))) as { slug?: unknown };
  if (typeof slug !== "string" || !/^[a-z0-9-]{1,60}$/.test(slug)) return new Response(null, { status: 400 });
  revalidateTag(shopTag(slug), { expire: 0 });
  return new Response(null, { status: 204 });
}
