import { fileURLToPath } from "node:url";
import { mergeConfig } from "vite";
import { defineConfig } from "vitest/config";
import { webdriverio } from "@vitest/browser-webdriverio";
import viteConfig from "./vite.config.ts";

export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      include: ["spec/**/*.spec.ts"],
      root: fileURLToPath(new URL("./", import.meta.url)),
      browser: {
        enabled: true,
        provider: webdriverio(),
        instances: [{ browser: "chrome" }],
      },
    },
  })
);
