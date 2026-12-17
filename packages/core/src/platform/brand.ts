/**
 * What the platform is called. Super Admin can change the name (Settings → Branding); texts in the code are written
 * with the first name, and brandText() puts the name of today in its place.
 */
export const DEFAULT_PLATFORM_NAME = "DevEngine POS";

/** "DevEngine POS" → "DevEngine": how people say it in a sentence. */
export const shortName = (name: string): string => name.replace(/\s+pos$/i, "").trim() || name;

export function brandText(text: string, name: string): string {
  if (name === DEFAULT_PLATFORM_NAME) return text;
  const short = shortName(name);
  return text.replace(/DevEngine POS|ডেভইঞ্জিন পস|DevEngine|ডেভইঞ্জিন/g, (m) => (m === "DevEngine POS" || m === "ডেভইঞ্জিন পস" ? name : short));
}
