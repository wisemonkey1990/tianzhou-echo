import { defineConfig } from "cf/config";

// 天轴回响：只有静态资源的 Worker（没有服务端代码），挂在 tianzhou.lightos.wiki。
// 部署：npm run build && cf deploy ./dist
export default defineConfig({
	worker: {
		name: "tianzhou",
		compatibilityDate: "2026-12-16",
		domains: ["tianzhou.lightos.wiki"],
		workersDev: false,
	},
});
