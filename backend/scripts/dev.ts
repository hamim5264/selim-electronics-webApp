// Development runner: compiles src/ with SWC in watch mode and restarts the process on change.
//   node scripts/dev.ts          API     (npm run dev:api from the root)
//   node scripts/dev.ts worker   worker  (npm run dev:worker)
import { spawn, spawnSync } from "node:child_process";

const entry = process.argv[2] === "worker" ? "worker" : "main";
const swc = ["swc", "src", "-d", "dist", "--strip-leading-paths", "--config-file", ".swcrc"];

// First build synchronously, so node has something to start.
const first = spawnSync("npx", swc, { stdio: "inherit" });
if (first.status !== 0) process.exit(first.status ?? 1);

const children = [
  spawn("npx", [...swc, "--watch", "--quiet"], { stdio: "inherit" }),
  spawn(process.execPath, ["--watch", "--enable-source-maps", `dist/${entry}.js`], { stdio: "inherit" }),
];

const stop = () => {
  for (const c of children) c.kill("SIGTERM");
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
