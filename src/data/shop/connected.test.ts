import { describe, expect, it } from "vitest";
import { permissionsOf, toProduct } from "./connected";
import { ALL_PERMISSIONS } from "./team";

describe("connected shop", () => {
  it("reads the owner's \"*\" as every permission, so all parts of the shop load", () => {
    expect(permissionsOf({ permissions: ["*"] })).toEqual(ALL_PERMISSIONS);
    for (const p of ["products.view", "stock.view", "suppliers.view", "purchases.view"]) expect(permissionsOf({ permissions: ["*"] })).toContain(p);
  });
  it("leaves another role's permissions as the server sent them", () => {
    expect(permissionsOf({ permissions: ["products.view"] })).toEqual(["products.view"]);
  });
  it("turns a hidden cost into 0 and uses the medium photo", () => {
    const p = toProduct({ id: "p1", cost: null, image: { thumb: "t", md: "m", lg: "l" } } as never);
    expect([p.cost, p.img]).toEqual([0, "m"]);
  });
});
