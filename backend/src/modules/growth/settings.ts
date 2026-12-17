import { WALLET_METHODS, readGrowthDoc, type GrowthSettings } from "@devengine/core/growth";
import type { StoreGrowth, WalletNumber } from "@devengine/contracts/growth";
import type { ShopSettingsView } from "@devengine/contracts/shop-settings";
import type { Tx } from "../../db/tenant-db.js";
import type { Who } from "../tenancy/who.js";

/** How this shop uses the growth tools. A shop that never saved them gets the defaults: everything that sends is off. */
export const readGrowth = async (tx: Tx): Promise<GrowthSettings> => readGrowthDoc((await tx.growthSettings.findFirst({ select: { doc: true } }))?.doc);

/** The shop's own numbers a buyer can send money to: switched on as a payment method, with a number. */
export const walletNumbers = (settings: ShopSettingsView): WalletNumber[] => {
  const p = settings.payments.value;
  return WALLET_METHODS.flatMap((method) => (p.payments[method] && p.pay.wallets[method].number ? [{ method, number: p.pay.wallets[method].number, type: p.pay.wallets[method].type }] : []));
};

/** The part of it the website has to know. */
export function storeGrowth(g: GrowthSettings, who: Who, settings: ShopSettingsView): StoreGrowth {
  const wallets = g.wallet.full || g.wallet.delivery ? walletNumbers(settings) : [], t = g.tracking, server = who.has("storefront.server_tracking");
  return {
    drafts: who.has("orders.incomplete") && g.unfinished.on ? g.unfinished.keepDays : null, wallets, walletFull: g.wallet.full && wallets.length > 0, walletDelivery: g.wallet.delivery && wallets.length > 0,
    tiktokPixelId: server ? t.tiktokPixelId : "", server: server && (t.facebook.on || t.tiktok.on), purchase: server && (t.facebook.on || t.tiktok.on) ? t.purchase : "placed", reviews: g.reviews.on,
  };
}
