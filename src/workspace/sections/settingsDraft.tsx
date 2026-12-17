// A settings section being edited, and its save bar. Shared by the settings screens.
import { useEffect, useState } from "react";
import type { PlatformSettings } from "../../data/types";
import { StickySaveBar } from "../../ui/Form";
import { useToast } from "../../ui/Toast";
import { W, errorText, useWsDb } from "../wsData";

/** Local draft of one settings section with a sticky save bar. */
export function useDraft<K extends keyof PlatformSettings>(key: K) {
  const saved = useWsDb(d => d.platform.settings[key]);
  const [draft, setDraft] = useState(saved);
  useEffect(() => setDraft(saved), [saved]);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  return { draft, setDraft, dirty, reset: () => setDraft(saved) };
}

export function Save<K extends keyof PlatformSettings>({ k, d }: { k: K; d: ReturnType<typeof useDraft<K>> }) {
  const toast = useToast();
  return <StickySaveBar dirty={d.dirty} onDiscard={d.reset} onSave={() => { W.saveSettings(k, d.draft).then(() => toast("Settings saved"), e => toast(errorText(e), "error")); }} />;
}
