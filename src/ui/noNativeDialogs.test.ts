// Project rule: never use the browser's native pop-ups. Use useConfirm / usePrompt from ui/Confirm.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = join(__dirname, "..");
const files = (dir: string): string[] =>
  readdirSync(dir).flatMap(n => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.tsx?$/.test(n) && !n.includes(".test.") ? [p] : [];
  });

describe("no native browser dialogs", () => {
  it("never calls window.confirm, alert or prompt", () => {
    const bad = files(root).flatMap(f =>
      readFileSync(f, "utf8").split("\n").flatMap((line, i) =>
        /\bwindow\.(confirm|alert|prompt)\s*\(|(^|[^.\w])(alert|prompt|confirm)\s*\(\s*["'`]/.test(line) ? [`${f.slice(root.length + 1)}:${i + 1}`] : []));
    expect(bad).toEqual([]);
  });
});
