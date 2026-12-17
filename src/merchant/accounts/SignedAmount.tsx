// A taka amount that may be below zero (an overdrawn bank account). Value is paisa.
import { useState } from "react";
import { toAsciiDigits } from "../../i18n/format";
import { TextInput } from "../../ui/Form";

export function SignedAmount({ label, paisa, onChange, hint }: { label: string; paisa: number; onChange: (p: number) => void; hint?: string }) {
  const [text, setText] = useState(paisa ? String(paisa / 100) : "");
  return (
    <TextInput label={label} hint={hint} inputMode="decimal" placeholder="0" value={text} onChange={e => {
      const v = toAsciiDigits(e.target.value).replace(/[^0-9.-]/g, "").replace(/(?!^)-/g, "");
      setText(v);
      const n = Number(v || 0);
      if (!Number.isNaN(n)) onChange(Math.round(n * 100));
    }} />
  );
}
