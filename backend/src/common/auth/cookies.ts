import type { Request, Response } from "express";

/** Refresh-token cookies. httpOnly + SameSite=Lax; Secure outside plain-http local dev. */
export const SHOP_REFRESH_COOKIE = "de_rt";
export const PLATFORM_REFRESH_COOKIE = "de_prt";

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

export function setRefreshCookie(res: Response, name: string, path: string, token: string, maxAgeMs: number, secure: boolean) {
  res.cookie(name, token, { httpOnly: true, secure, sameSite: "lax", path, maxAge: maxAgeMs });
}

export function clearRefreshCookie(res: Response, name: string, path: string, secure: boolean) {
  res.clearCookie(name, { httpOnly: true, secure, sameSite: "lax", path });
}
