import { BlockList, isIP } from "node:net";

/** One address or CIDR range per line (or comma-separated); "#" starts a comment. */
function entries(text: string): string[] {
  return text.split(/[\n,]/).map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
}

/** "::ffff:203.0.113.4" (IPv4 over an IPv6 socket) → "203.0.113.4". */
const plain = (ip: string) => ip.replace(/^::ffff:(?=\d+\.)/i, "");

function add(list: BlockList, entry: string): boolean {
  const [addr, bits, extra] = entry.split("/");
  const v = isIP(addr);
  if (!v || extra !== undefined) return false;
  const family = v === 4 ? "ipv4" : "ipv6";
  if (bits === undefined) list.addAddress(addr, family);
  else {
    const n = Number(bits);
    if (!/^\d{1,3}$/.test(bits) || n > (v === 4 ? 32 : 128)) return false;
    list.addSubnet(addr, n, family);
  }
  return true;
}

/** The lines that are no valid address or range. */
export const badIpEntries = (text: string): string[] => entries(text).filter((e) => !add(new BlockList(), e));

/** True when the list is empty (no restriction) or contains the address. */
export function ipAllowed(text: string, ip: string | undefined): boolean {
  const list = new BlockList();
  const valid = entries(text).filter((e) => add(list, e));
  if (!valid.length) return true;
  const addr = plain(ip ?? "");
  const v = isIP(addr);
  return v !== 0 && list.check(addr, v === 4 ? "ipv4" : "ipv6");
}
