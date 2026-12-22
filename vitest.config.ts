import { fileURLToPath } from "node:url";
import { mergeConfig } from "vite";
import { defineConfig } from "vitest/config";
import { playwright } from "@vitest/browser-playwright";
import viteConfig from "./vite.config.ts";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      include: ["spec/**/*.spec.ts"],
      root: fileURLToPath(new URL("./", import.meta.url)),
      browser: {
        enabled: true,
        // Uses installed Google Chrome, so there is no need to download a browser.
        provider: playwright({ launchOptions: { channel: "chrome" } }),
        instances: [{ browser: "chromium" }],
      },
    },
  })
);
