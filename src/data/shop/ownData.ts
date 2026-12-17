// The shop's own data, API keys and webhooks, who did what, all shops of one person (docs: packages/contracts/open-data).
import type {
  ApiKeyInput, ApiKeyMade, ApiKeyView, DataCopyInput, DataCopyView, DeliveryView, EndpointInput, EndpointMade, EndpointView, MovingCheck, MovingInput, MovingView, MyShop, OpenSetup,
  ShopActivityPage,
} from "@devengine/contracts/open-data";
import { api, apiBlob } from "../../api/client";
import { saveFile } from "../../workspace/export";
import type { Tenant } from "../types";
import { shopApi } from "./connected";

const LONG = 10 * 60_000;
const at = (t: Tenant, path: string) => `/t/${encodeURIComponent(t.slug)}${path}`;
const day = () => new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10);

export const dataCopies = async (t: Tenant) => (await shopApi<{ items: DataCopyView[] }>(t, "GET", "/data/copies")).items;
export const makeCopy = (t: Tenant, i: DataCopyInput) => shopApi<DataCopyView>(t, "POST", "/data/copies", i);
export const downloadCopy = async (t: Tenant, c: DataCopyView) => saveFile(`${t.slug}-${c.createdAt.slice(0, 10)}.zip`, await apiBlob(at(t, `/data/copies/${c.id}/file`), "shop", undefined, LONG));
export const downloadKhata = async (t: Tenant, format: "xlsx" | "pdf", lang: "en" | "bn") => saveFile(`khata-${day()}.${format}`, await apiBlob(at(t, `/data/khata?format=${format}&lang=${lang}`), "shop", undefined, LONG));

export const movings = async (t: Tenant) => (await shopApi<{ items: MovingView[] }>(t, "GET", "/moving")).items;
export const movingOne = (t: Tenant, id: string) => shopApi<MovingView>(t, "GET", `/moving/${id}`);
export const checkMoving = (t: Tenant, i: MovingInput) => shopApi<MovingCheck>(t, "POST", "/moving/check", i, undefined, 120_000);
/** The id comes with it: sending it again is the same import. */
export const startMoving = (t: Tenant, i: MovingInput) => shopApi<MovingView>(t, "POST", "/moving", i, undefined, 120_000);
export const undoMoving = (t: Tenant, id: string) => shopApi<MovingView>(t, "POST", `/moving/${id}/undo`, {});

export const activityPage = (t: Tenant, query: string) => shopApi<ShopActivityPage>(t, "GET", `/activity?${query}`);
export const myShops = async () => (await api<{ items: MyShop[] }>("GET", "/me/shops", undefined, "shop")).items;

export const openSetup = (t: Tenant) => shopApi<OpenSetup>(t, "GET", "/api");
export const makeKey = (t: Tenant, i: ApiKeyInput) => shopApi<ApiKeyMade>(t, "POST", "/api/keys", i);
export const revokeKey = (t: Tenant, id: string) => shopApi<ApiKeyView>(t, "POST", `/api/keys/${id}/revoke`, {});
export const addEndpoint = (t: Tenant, i: EndpointInput) => shopApi<EndpointMade>(t, "POST", "/api/webhooks", i);
export const saveEndpoint = (t: Tenant, id: string, i: EndpointInput) => shopApi<EndpointView>(t, "PUT", `/api/webhooks/${id}`, i);
export const dropEndpoint = (t: Tenant, id: string) => shopApi<unknown>(t, "DELETE", `/api/webhooks/${id}`);
export const newSecret = (t: Tenant, id: string) => shopApi<EndpointMade>(t, "POST", `/api/webhooks/${id}/secret`, {});
export const testEndpoint = (t: Tenant, id: string) => shopApi<DeliveryView>(t, "POST", `/api/webhooks/${id}/test`, {});
export const deliveries = (t: Tenant, id: string, cursor?: string | null) => shopApi<{ items: DeliveryView[]; nextCursor: string | null }>(t, "GET", `/api/webhooks/${id}/deliveries${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`);
export const sendAgain = (t: Tenant, id: string) => shopApi<DeliveryView>(t, "POST", `/api/deliveries/${id}/again`, {});
