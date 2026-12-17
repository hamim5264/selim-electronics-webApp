// The design catalogue is shared with the backend and the storefront app: packages/core/src/themes.ts.
import type { ThemeDoc } from "./types";

export * from "@devengine/core/themes";

/** Reviews for the demo shop only. A real shop starts without any: it writes down what its own customers said. */
const DEMO_QUOTES = [{ name: "Nusrat, Dhanmondi", text: "Delivered next day and exactly as shown." }, { name: "Rakib, Mirpur", text: "Paid cash on delivery, no hassle at all." }, { name: "Sumaiya, Tongi", text: "They called to confirm before shipping. Trustworthy shop." }];
export const withDemoQuotes = (doc: ThemeDoc): ThemeDoc => ({ ...doc, home: doc.home.map(s => (s.type === "testimonials" && !(s.settings.quotes as unknown[] | undefined)?.length ? { ...s, settings: { ...s.settings, quotes: DEMO_QUOTES } } : s)) });
