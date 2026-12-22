import { defineConfig } from "vite";
import { resolve } from "path";
import dts from "vite-plugin-dts";
import banner from "vite-plugin-banner";
import packageInfo from "./package.json" with { type: "json" };

export default defineConfig({
  plugins: [
    dts({
      insertTypesEntry: true,
      outDirs: [
        { dir: "./dist/types", moduleFormat: "esm" },
        { dir: "./dist/types", moduleFormat: "cjs" },
      ],
      strictOutput: false,
      include: "./src",
      // Public types rely on globals from this package. TypeScript no longer adds
      // the reference by itself, and the plugin drops one written in the sources.
      beforeWriteFile: (filePath, content) =>
        /fsa-mock\.d\.[cm]ts$/.test(filePath) &&
        !content.startsWith("/// <reference")
          ? {
              content: `/// <reference types="wicg-file-system-access" />\n${content}`,
            }
          : undefined,
    }),
    banner(
      `${packageInfo.name} ${packageInfo.version}\n© 2023 ${packageInfo.author}\nLicense: ${packageInfo.license}`
    ),
  ],
  build: {
    // Default target of Vite 4. Kept to not raise browser requirements.
    target: ["es2020", "edge88", "firefox78", "chrome87", "safari14"],
    sourcemap: true,
    lib: {
      entry: resolve(import.meta.dirname, "src/index.ts"),
      name: "fsaMock",
      fileName: "fsa-mock",
    },
  },
});
