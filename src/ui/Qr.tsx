// A QR code drawn as SVG, made in the browser: an authenticator key must not go to anybody's QR service.
// Byte mode, error correction M, versions 1 to 12 (287 bytes): enough for an otpauth:// link.
import { useMemo } from "react";

/** Per version: [error correction bytes per block, blocks of the first kind, data bytes in them, blocks of the second kind (one byte longer)]. */
const M: [ecc: number, a: number, size: number, b: number][] = [
  [10, 1, 16, 0], [16, 1, 28, 0], [26, 1, 44, 0], [18, 2, 32, 0], [24, 2, 43, 0], [16, 4, 27, 0], [18, 4, 31, 0], [22, 2, 38, 2], [22, 3, 36, 2], [26, 4, 43, 1], [30, 1, 50, 4], [22, 6, 36, 2],
];
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58]];

const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = (x << 1) ^ (x & 128 ? 0x11d : 0); }
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
function ecc(data: number[], n: number): number[] {
  let gen = [1];
  for (let i = 0; i < n; i++) gen = [...gen, 0].map((c, j) => c ^ (j ? mul(gen[j - 1], EXP[i]) : 0));
  const rest = [...data, ...new Array<number>(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = rest[i]; if (f) gen.forEach((g, j) => { rest[i + j] ^= mul(g, f); }); }
  return rest.slice(data.length);
}
const MASK: ((r: number, c: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0, r => r % 2 === 0, (_, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0, (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** Rows of dark (true) and light modules, without the quiet border. Null: the text is too long. */
export function qr(text: string): boolean[][] | null {
  const bytes = [...new TextEncoder().encode(text)];
  const index = M.findIndex(([, a, size, b], i) => a * size + b * (size + 1) >= bytes.length + (i < 9 ? 2 : 3));
  if (index < 0) return null;
  const version = index + 1, [n, a, size, b] = M[index], total = a * size + b * (size + 1), N = version * 4 + 17;
  // the text as bits, padded to fill the symbol
  const bits: number[] = [], put = (v: number, len: number) => { for (let i = len - 1; i >= 0; i--) bits.push((v >> i) & 1); };
  put(4, 4);
  put(bytes.length, version < 10 ? 8 : 16);
  bytes.forEach(x => put(x, 8));
  put(0, Math.min(4, total * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  for (let pad = 0xec; bits.length < total * 8; pad ^= 0xec ^ 0x11) put(pad, 8);
  const data = Array.from({ length: total }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(""), 2));
  // blocks, then one byte of each in turn
  const blocks: number[][] = [];
  for (let i = 0, at = 0; i < a + b; i++) { const len = i < a ? size : size + 1; blocks.push(data.slice(at, at + len)); at += len; }
  const checks = blocks.map(x => ecc(x, n)), words: number[] = [];
  for (let i = 0; i <= size; i++) blocks.forEach(x => { if (i < x.length) words.push(x[i]); });
  for (let i = 0; i < n; i++) checks.forEach(x => words.push(x[i]));

  const dark = Array.from({ length: N }, () => new Array<boolean>(N).fill(false)), fixed = Array.from({ length: N }, () => new Array<boolean>(N).fill(false));
  const set = (r: number, c: number, v: boolean) => { if (r >= 0 && c >= 0 && r < N && c < N) { dark[r][c] = v; fixed[r][c] = true; } };
  for (let i = 0; i < N; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [y, x] of [[3, 3], [3, N - 4], [N - 4, 3]]) for (let r = -4; r <= 4; r++) for (let c = -4; c <= 4; c++) { const d = Math.max(Math.abs(r), Math.abs(c)); set(y + r, x + c, d !== 2 && d !== 4); }
  const at = ALIGN[index], last = at.length - 1;
  at.forEach((y, i) => at.forEach((x, j) => {
    if ((i === 0 && j === 0) || (i === 0 && j === last) || (i === last && j === 0)) return;
    for (let r = -2; r <= 2; r++) for (let c = -2; c <= 2; c++) set(y + r, x + c, Math.max(Math.abs(r), Math.abs(c)) !== 1);
  }));
  const format = (mask: number) => {
    let rem = mask; // level M is 00
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const f = ((mask << 10) | rem) ^ 0x5412, bit = (i: number) => ((f >> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(i, 8, bit(i));
    set(7, 8, bit(6)); set(8, 8, bit(7)); set(8, 7, bit(8));
    for (let i = 9; i < 15; i++) set(8, 14 - i, bit(i));
    for (let i = 0; i < 8; i++) set(8, N - 1 - i, bit(i));
    for (let i = 8; i < 15; i++) set(N - 15 + i, 8, bit(i));
    set(N - 8, 8, true);
  };
  format(0);
  if (version >= 7) {
    let rem = version;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
    const v = (version << 12) | rem;
    for (let i = 0; i < 18; i++) { const on = ((v >> i) & 1) === 1, p = N - 11 + (i % 3), q = Math.floor(i / 3); set(p, q, on); set(q, p, on); }
  }
  // up and down in pairs of columns, from the right
  let k = 0;
  for (let right = N - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < N; v++) for (let j = 0; j < 2; j++) {
      const c = right - j, r = ((right + 1) & 2) === 0 ? N - 1 - v : v;
      if (!fixed[r][c] && k < words.length * 8) { dark[r][c] = ((words[k >> 3] >> (7 - (k & 7))) & 1) === 1; k++; }
    }
  }
  const flip = (mask: number) => { for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (!fixed[r][c] && MASK[mask](r, c)) dark[r][c] = !dark[r][c]; };
  // the mask with the fewest long runs, blocks of one colour and false corners
  const penalty = () => {
    let p = 0, on = 0;
    for (let t = 0; t < 2; t++) for (let i = 0; i < N; i++) {
      const row = Array.from({ length: N }, (_, j) => ((t ? dark[j][i] : dark[i][j]) ? "1" : "0")).join("");
      for (const run of row.match(/0{5,}|1{5,}/g) ?? []) p += run.length - 2;
      for (let j = 0; j + 11 <= N; j++) { const x = row.slice(j, j + 11); if (x === "10111010000" || x === "00001011101") p += 40; }
      if (!t) on += row.split("1").length - 1;
    }
    for (let r = 0; r + 1 < N; r++) for (let c = 0; c + 1 < N; c++) if (dark[r][c] === dark[r][c + 1] && dark[r][c] === dark[r + 1][c] && dark[r][c] === dark[r + 1][c + 1]) p += 3;
    return p + Math.floor(Math.abs((on * 20) / (N * N) - 10)) * 10;
  };
  let best = 0, least = Infinity;
  for (let m = 0; m < 8; m++) { format(m); flip(m); const p = penalty(); if (p < least) { least = p; best = m; } flip(m); }
  format(best);
  flip(best);
  return dark;
}

export default function Qr({ text, label, size = 184 }: { text: string; label: string; size?: number }) {
  const rows = useMemo(() => qr(text), [text]);
  if (!rows) return null;
  const n = rows.length + 8; // four light modules on every side
  return (
    <svg role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${n} ${n}`} shapeRendering="crispEdges" className="rounded-xl bg-white">
      <path d={rows.flatMap((row, r) => row.map((on, c) => (on ? `M${c + 4},${r + 4}h1v1h-1z` : ""))).join("")} fill="#000" />
    </svg>
  );
}
