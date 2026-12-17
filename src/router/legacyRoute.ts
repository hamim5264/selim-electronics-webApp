import { publicPage, type PublicPage } from "../marketing/brand";
import { say } from "../brand";

export type AppState = "landing" | "public" | "auth" | "signup" | "app" | "platform" | "platformAuth" | "storefront" | "invite";

export type RouteState = { view: AppState; publicPage: PublicPage; workspacePage: string; tenant: string };
export const publicPaths: Record<string, PublicPage> = { product: "about", about: "about", blog: "blog", contact: "contact", support: "support", pricing: "pricing", privacy: "privacy", terms: "terms", cookies: "cookies", accessibility: "accessibility" };
export const DEFAULT_TENANT = "selim-electronics";

export const BASE_PATH = import.meta.env.BASE_URL.replace(/\/+$/, "");

export function getAppPath() {
  const rawPath = window.location.pathname;
  const stripped = BASE_PATH && rawPath.startsWith(BASE_PATH) ? rawPath.slice(BASE_PATH.length) : rawPath;
  return stripped.replace(/\/+$/, "") || "/";
}

export function readRoute(): RouteState {
  const appPath = getAppPath();
  const path = appPath;
  const segments = path.split("/").filter(Boolean);
  if (path === "/") return { view: "landing", publicPage: "about", workspacePage: "dashboard", tenant: DEFAULT_TENANT };
  // Legacy public entry retained for existing shared links. The canonical marketing URL is `/`.
  if (path === "/branding") return { view: "landing", publicPage: "about", workspacePage: "dashboard", tenant: DEFAULT_TENANT };
  if (path === "/workspace") return { view: "platformAuth", publicPage: "about", workspacePage: "dashboard", tenant: "devengine" };
  if (segments[0] === "workspace") return { view: "platform", publicPage: "about", workspacePage: segments[1] === "dashboard" || !segments[1] ? "overview" : segments[1], tenant: "devengine" };
  if (path === "/signin") return { view: "auth", publicPage: "about", workspacePage: "dashboard", tenant: "your-business" };
  if (path === "/platform" || path.startsWith("/platform/")) return { view: "platform", publicPage: "about", workspacePage: "overview", tenant: "devengine" };
  if (segments.length === 2 && segments[0] === "invite") return { view: "invite", publicPage: "about", workspacePage: segments[1], tenant: DEFAULT_TENANT };
  if (segments.length >= 2 && segments[1] === "admin") return { view: "app", publicPage: "about", workspacePage: segments[2] || "dashboard", tenant: segments[0] };
  if (segments.length >= 2 && segments[1] === "login") return { view: "auth", publicPage: "about", workspacePage: "dashboard", tenant: segments[0] };
  if (segments.length >= 3 && segments[1] === "workspace") return { view: "app", publicPage: "about", workspacePage: segments[2] || "dashboard", tenant: segments[0] };
  if (path === "/login") return { view: "auth", publicPage: "about", workspacePage: "dashboard", tenant: DEFAULT_TENANT };
  if (path === "/signup") return { view: "signup", publicPage: "about", workspacePage: "dashboard", tenant: DEFAULT_TENANT };
  const publicPage = publicPaths[path.slice(1)];
  if (publicPage) return { view: "public", publicPage, workspacePage: "dashboard", tenant: DEFAULT_TENANT };
  if (segments.length >= 1) return { view: "storefront", publicPage: "about", workspacePage: segments[1] || "home", tenant: segments[0] };
  return { view: "landing", publicPage: "about", workspacePage: "dashboard", tenant: DEFAULT_TENANT };
}

export function setPageMetadata(route: RouteState) {
  const workspaceTitle = route.workspacePage === "dashboard" ? "Workspace" : route.workspacePage.replace(/-/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
  const publicTitle = route.view === "public" ? publicPage(route.publicPage).eyebrow : "";
  const title = route.view === "invite" ? "Invitation" : route.view === "auth" ? "Workspace Sign In" : route.view === "signup" ? "Business Registration" : route.view === "platform" || route.view === "platformAuth" ? "Super Admin" : route.view === "app" ? workspaceTitle : route.view === "storefront" ? "Storefront" : publicTitle || "Retail Command Center";
  document.title = `${route.view === "invite" || route.view === "landing" || route.view === "public" || route.view === "signup" || route.view === "platform" || route.view === "platformAuth" ? say("DevEngine POS") : route.tenant.replace(/-/g, " ")} | ${title}`;
  const description = route.view === "public" ? publicPage(route.publicPage).lead : say("DevEngine: a professional retail command center for sales, inventory, finance and growth.");
  document.querySelector('meta[name="description"]')?.setAttribute("content", description);
}

