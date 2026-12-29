import { defineConfig } from "vite";

export default defineConfig({
  // サブパスに置いても動くように相対パスにする
  base: "./",
  worker: { format: "es" },
});
