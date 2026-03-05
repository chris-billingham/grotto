import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    passWithNoTests: true,
    setupFiles: ["./src/__tests__/setup.ts"],
  },
});
