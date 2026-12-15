import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import path from "node:path";

const dir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: [
      // The real `server-only` package throws outside an RSC graph; swap it for
      // an empty module so server-side libs (e.g. lib/magic.ts) can be tested.
      { find: "server-only", replacement: path.resolve(dir, "test/server-only.stub.ts") },
      // Mirror the tsconfig "@/*" -> "src/*" path alias.
      { find: /^@\/(.*)$/, replacement: `${path.resolve(dir, "src")}/$1` },
    ],
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
