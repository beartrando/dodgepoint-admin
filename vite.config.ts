import react from "@vitejs/plugin-react";
import {defineConfig} from "vitest/config";

// Для разработки: GATEWAY_URL — куда отправлять запросы (на сервере их разводит nginx).
const gateway = process.env.GATEWAY_URL ?? "http://localhost:9090";

export default defineConfig({
    base: "/admin/",
    plugins: [react()],
    define: {__APP_VERSION__: JSON.stringify(process.env.APP_VERSION ?? "dev")},
    // Встроенных в страницу данных нет: их запрещает Content-Security-Policy в nginx.
    build: {assetsInlineLimit: 0, modulePreload: {polyfill: false}},
    server: {proxy: Object.fromEntries(["/auth", "/management"].map(path => [path, {target: gateway, changeOrigin: true}]))},
    test: {environment: "jsdom", restoreMocks: true},
});
