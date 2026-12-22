import { defineConfig } from "vite";
import { resolve } from "path";
import dts from "vite-plugin-dts";
import banner from "vite-plugin-banner";
import packageInfo from "./package.json" with { type: "json" };

export default defineConfig({
  plugins: [
    dts({
      insertTypesEntry: true,
      outDirs: "./dist/types",
      strictOutput: false,
      include: "./src",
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
