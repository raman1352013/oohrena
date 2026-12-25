import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    testTimeout: 20_000, // a busy computer needs more than 5 s for the first render of a page
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "./src") },
  },
});
