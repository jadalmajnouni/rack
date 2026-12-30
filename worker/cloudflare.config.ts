import { bindings, defineConfig } from "cf/config";
import { GOOGLE_CLIENT_ID } from "../js/config.js";

export default defineConfig((ctx) => {
  const local = ctx.mode === "development";
  return {
    worker: {
      name: "rack-api",
      entrypoint: "./src/index.js",
      compatibilityDate: "2026-12-01",
      env: {
        DB: bindings.d1({ name: "rack" }),
        LIMIT: bindings.rateLimit({ namespace: "7201", simple: { limit: 300, period: 60 } }),
        SIGN_IN_LIMIT: bindings.rateLimit({ namespace: "7202", simple: { limit: 10, period: 60 } }),
        PIN_LIMIT: bindings.rateLimit({ namespace: "7203", simple: { limit: 150, period: 60 } }),
        GOOGLE_CLIENT_ID: bindings.text(GOOGLE_CLIENT_ID),
        ORIGINS: bindings.text(local ? "http://localhost:8000" : "https://jadalmajnouni.github.io"),
      },
    },
  };
});
