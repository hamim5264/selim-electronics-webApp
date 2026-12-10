import { createContext, useCallback, useContext, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon";

type Kind = "success" | "error" | "info";
type Toast = { id: number; kind: Kind; text: string };
const Ctx = createContext<(text: string, kind?: Kind) => void>(() => {});

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: Kind = "success") => {
    const id = Date.now() + Math.random();
    setItems(prev => [...prev.slice(-2), { id, kind, text }]);
    setTimeout(() => setItems(prev => prev.filter(t => t.id !== id)), 3800);
  }, []);
  return (
    <Ctx.Provider value={push}>
      {children}
      {createPortal(
        <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[60] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:items-end sm:pr-6">
          {items.map(t => (
            <div key={t.id} className="ui-pop pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-2xl bg-black px-4 py-3 text-[13px] font-medium text-white shadow-2xl">
              <span className={t.kind === "error" ? "text-red-400" : "text-brand"}>
                <Icon name={t.kind === "error" ? "alertCircle" : t.kind === "info" ? "info" : "checkCircle"} size={16} />
              </span>
              {t.text}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </Ctx.Provider>
  );
}

export function useToast() {
  return useContext(Ctx);
}
