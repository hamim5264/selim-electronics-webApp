import { useState } from "react";

function initials(name: string) {
  return name.replace(/^(md|mo)\.?\s+/i, "").split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
}

/** Round photo with an initials fallback when there is no image or it fails to load. `whole`: a logo, never cut to fit. */
export default function Avatar({ src, name, size = 32, square = false, light = false, whole = false, className = "" }: { src?: string | null; name: string; size?: number; square?: boolean; light?: boolean; whole?: boolean; className?: string }) {
  const [bad, setBad] = useState<string | null>(null); // the address that failed: a new photo gets its chance
  const shape = square ? "rounded-[28%]" : "rounded-full";
  if (src && bad !== src) {
    return (
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        onError={() => setBad(src)}
        className={`shrink-0 ${whole ? "bg-white object-contain ring-1 ring-black/10" : "object-cover"} ${shape} ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center font-bold ${light ? "bg-white text-black" : "bg-black text-white"} ${shape} ${className}`}
      style={{ width: size, height: size, fontSize: Math.max(9, Math.round(size * 0.36)) }}
    >
      {initials(name)}
    </span>
  );
}

/** Square product photo on a soft background; falls back to a neutral tile. */
export function ProductThumb({ src, name, size, className = "" }: { src?: string; name: string; size?: number; className?: string }) {
  const [broken, setBroken] = useState(false);
  const box = size ? { width: size, height: size } : undefined;
  return (
    <span className={`relative block shrink-0 overflow-hidden bg-neutral-100 ${className}`} style={box}>
      {src && !broken ? (
        <img src={src} alt={name} loading="lazy" onError={() => setBroken(true)} className="h-full w-full object-cover" />
      ) : (
        <span className="flex h-full w-full items-center justify-center text-[11px] font-bold text-neutral-500">{initials(name)}</span>
      )}
    </span>
  );
}
