// Bundles a TS test with the app's aliases and runs it in Node.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const entry = process.argv[2];
const out = join(root, "node_modules/.cache/test-bundle.mjs");
await build({
  entryPoints: [join(root, entry)],
  bundle: true,
  platform: "node",
  format: "esm",
  outfile: out,
  alias: { "@": join(root, "src") },
  define: { "import.meta.env.VITE_POSE_MODEL_URL": "undefined", "import.meta.env.BASE_URL": '"/"' },
  external: ["@mediapipe/tasks-vision"],
  logLevel: "error",
});
await import(out);
