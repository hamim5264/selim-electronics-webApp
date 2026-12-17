// How to use the open API and check a webhook, for the developer the shop works with. Code stays in English.
import { API_PER_MINUTE, MAX_TRIES, SIGNATURE_MINUTES } from "@devengine/core/openData";
import { API_BASE } from "../../../api/config";
import { useLocale } from "../../../i18n";
import { Card } from "../../kit";

const ROUTES: [string, string, string, string][] = [
  ["GET", "/products", "Products: ?sku= ?barcode= ?updatedSince=", "products.read"], ["GET", "/products/{id}", "One product", "products.read"], ["POST", "/products", "Add a product", "products.write"],
  ["GET", "/stock", "Stock of each branch: ?productId= ?branchId=", "stock.read"],
  ["GET", "/customers", "Customers with dues: ?phone= ?updatedSince=", "customers.read"], ["GET", "/customers/{id}", "One customer", "customers.read"], ["POST", "/customers", "Add a customer", "customers.write"],
  ["GET", "/orders", "Orders: ?status= ?from= ?to=", "orders.read"], ["GET", "/orders/{id}", "One order", "orders.read"], ["POST", "/orders", "Create an order", "orders.write"],
  ["GET", "/sales", "Sales: ?from= ?to=", "sales.read"], ["GET", "/sales/{id}", "One sale", "sales.read"],
];

const Code = ({ children }: { children: string }) => <pre className="overflow-x-auto rounded-xl bg-neutral-950 px-4 py-3 font-mono text-[12px] leading-relaxed text-neutral-100">{children}</pre>;

export default function ApiGuide({ docsUrl }: { docsUrl: string | null }) {
  const { tr, num } = useLocale();
  const base = new URL(`${API_BASE}/open`, window.location.origin).href;
  return (
    <div className="space-y-4">
      <Card title={tr("Start", "শুরু")}>
        <div className="space-y-3 text-[13.5px] text-neutral-700">
          <p>{tr("Every request carries the key. Money is in paisa (৳1 = 100), times are in UTC.", "প্রতিটি রিকোয়েস্টে কী থাকে। টাকা পয়সায় (৳১ = ১০০), সময় UTC-তে।")}</p>
          <Code>{`curl "${base}/products?limit=50" \\\n  -H "Authorization: Bearer YOUR_KEY"`}</Code>
          <p>{tr(`A list gives "items" and "nextCursor": send it back as ?cursor= for the next page, until it is null. One key may ask ${API_PER_MINUTE} times a minute.`, `তালিকায় "items" ও "nextCursor" থাকে: পরের পাতার জন্য ?cursor= দিয়ে পাঠান, null হওয়া পর্যন্ত। একটি কী মিনিটে ${num(API_PER_MINUTE)} বার চাইতে পারে।`)}</p>
        </div>
      </Card>
      <Card title={tr("What you can ask for", "যা চাইতে পারেন")} pad={false}>
        <ul className="divide-y divide-neutral-100">
          {ROUTES.map(([m, path, what, scope]) => (
            <li key={m + path} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 px-4 py-2.5 text-[13px] sm:px-5">
              <span className="w-11 shrink-0 font-mono text-[11.5px] font-bold text-neutral-500">{m}</span><span className="w-36 shrink-0 font-mono text-[12.5px] font-semibold text-black">{path}</span>
              <span className="min-w-0 flex-1 basis-48 text-neutral-600">{what}</span><span className="font-mono text-[11px] text-neutral-400">{scope}</span>
            </li>
          ))}
        </ul>
        {docsUrl && <p className="border-t border-neutral-100 px-4 py-3 text-[13px] sm:px-5"><a href={docsUrl} target="_blank" rel="noreferrer" className="font-semibold text-black underline">{tr("Every field, with examples (opens in a new tab)", "প্রতিটি ঘর, উদাহরণসহ (নতুন ট্যাবে খুলবে)")}</a></p>}
      </Card>
      <Card title={tr("Create something", "কিছু তৈরি করা")}>
        <div className="space-y-3 text-[13.5px] text-neutral-700">
          <p>{tr("Send your own Idempotency-Key, a new UUID for each order. If the answer is lost, send the same key again: the order is made only once.", "নিজের Idempotency-Key দিন, প্রতি অর্ডারে একটি নতুন UUID। উত্তর না এলে একই কী দিয়ে আবার পাঠান: অর্ডার একবারই হবে।")}</p>
          <Code>{`curl -X POST "${base}/orders" \\\n  -H "Authorization: Bearer YOUR_KEY" \\\n  -H "Idempotency-Key: 6f1d2c1e-8a53-4f0e-9d0b-2f6a0c9b7e11" \\\n  -H "Content-Type: application/json" \\\n  -d '{"shipTo":{"name":"Example","phone":"01700000001","district":"Dhaka","line":"House 1, Road 1"},\n       "items":[{"productId":"PRODUCT_ID","qty":1}]}'`}</Code>
          <p>{tr("When something is wrong the answer has a code and a sentence:", "ভুল হলে উত্তরে একটি কোড ও একটি বাক্য থাকে:")}</p>
          <Code>{`{ "error": { "code": "validation_failed", "message": "…", "requestId": "…" } }`}</Code>
        </div>
      </Card>
      <Card title={tr("Check a webhook", "ওয়েবহুক যাচাই")}>
        <div className="space-y-3 text-[13.5px] text-neutral-700">
          <p>{tr(`Answer with any 2xx within 20 seconds. Otherwise we try again, up to ${MAX_TRIES} times over a day and a half. The same message can arrive twice: its "id" stays the same.`, `২০ সেকেন্ডের মধ্যে যেকোনো 2xx উত্তর দিন। না হলে দেড় দিনে সর্বোচ্চ ${num(MAX_TRIES)} বার আবার পাঠাই। একই মেসেজ দুবার আসতে পারে: "id" একই থাকে।`)}</p>
          <Code>{`// X-Webhook-Signature: t=1735689600,v1=5257a8…\nimport { createHmac, timingSafeEqual } from "node:crypto";\n\nfunction isFromMyShop(header, rawBody, secret) {\n  const { t, v1 } = Object.fromEntries(header.split(",").map(p => p.split("=")));\n  if (Math.abs(Date.now() / 1000 - Number(t)) > ${SIGNATURE_MINUTES * 60}) return false; // too old\n  const mine = createHmac("sha256", secret).update(\`\${t}.\${rawBody}\`).digest("hex");\n  return v1.length === mine.length && timingSafeEqual(Buffer.from(v1), Buffer.from(mine));\n}`}</Code>
        </div>
      </Card>
    </div>
  );
}
