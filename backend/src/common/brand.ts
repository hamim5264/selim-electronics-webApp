import { DEFAULT_PLATFORM_NAME, brandText as text, shortName } from "@devengine/core/platform/brand";

// The name Super Admin gave the platform, for messages, documents and who-did-it lines. Read when the program starts and
// every minute (db/brand-name.ts), so it is at hand where nothing can wait for the database.
let name = DEFAULT_PLATFORM_NAME;
export const setBrandName = (n: string): void => void (name = n);
export const brandName = (): string => name;
export const brandShort = (): string => shortName(name);
/** A text written with "DevEngine", with the platform's own name in it. */
export const brandText = (s: string): string => text(s, name);
