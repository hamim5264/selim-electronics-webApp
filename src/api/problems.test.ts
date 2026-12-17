import { expect, it } from "vitest";
import { pageOf } from "./problems";

it("names the kind of page, never an id, a secret link or the shop", () => {
  expect(pageOf("/rahim-electronics/admin/orders/01a27ed7-1d5a-7446-91a4-c44d6fb34f51")).toEqual({ page: "/:shop/admin/orders/:id", shop: "rahim-electronics" });
  expect(pageOf("/shop24/login")).toEqual({ page: "/:shop/login", shop: "shop24" });
  expect(pageOf("/invite/ZQy_SRf9RpW9evr8u4KxJmCFNtMMs7EOix9Svii_TeU")).toEqual({ page: "/invite/:id", shop: undefined });
  expect(pageOf("/workspace/settings/problems")).toEqual({ page: "/workspace/settings/problems", shop: undefined });
  expect(pageOf("/")).toEqual({ page: "/", shop: undefined });
});
