import { expect, it } from "vitest";
import { shotsOf } from "./gallery";

const s = (n: string) => ({ sm: n, md: n, lg: n });
it("shows the product's photos, then each variant's own once", () => {
  expect(shotsOf([s("a"), s("b")], s("a"), [{ img: s("b") }, { img: s("c") }, { img: null }]).map(x => x.md)).toEqual(["a", "b", "c"]);
  expect(shotsOf(undefined, s("a"), []).map(x => x.md)).toEqual(["a"]);
  expect(shotsOf([], null, [])).toEqual([]);
});
