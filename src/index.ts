import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { createServices } from './container.js';
import { createPluginApp } from './plugin/app.js';
import { pluginOptionsFromEnv } from './plugin/config.js';
import { fileAssets } from './plugin/static.js';

const services = createServices();

// 排程同步：依 PocketBase sync_schedule 的設定定期執行完整同步（預設關閉）
void services.scheduler.start();

// 內部 API：只給 PocketBase 呼叫（X-Webhook-Secret）
const port = Number(process.env.HONO_PORT || 3000);
serve({ fetch: createApp(services).fetch, port });
console.log(`Hono internal service listening on http://0.0.0.0:${port}`);

// LiteLLM plugin：對瀏覽器開放，另外監聽一個連接埠。
// 設定錯誤時只停用 plugin，不影響 PocketBase 呼叫的內部 API。
let pluginOptions: ReturnType<typeof pluginOptionsFromEnv> = null;
try {
  pluginOptions = pluginOptionsFromEnv();
} catch (err) {
  console.error(`LiteLLM plugin 設定錯誤，不啟動 plugin：${err instanceof Error ? err.message : String(err)}`);
}
if (pluginOptions) {
  const pluginPort = Number(process.env.PLUGIN_PORT || 3100);
  // 前端由 npm run build:client 打包到這裡（npm run build、npm run dev 都會先打包）
  const publicDir = resolve(process.env.PLUGIN_PUBLIC_DIR || 'dist/plugin/public');
  if (!existsSync(resolve(publicDir, 'app.js'))) {
    console.error(`找不到 plugin 前端（${publicDir}/app.js），請先執行 npm run build:client`);
  }
  serve({ fetch: createPluginApp({ ...services, assets: fileAssets(publicDir) }, pluginOptions).fetch, port: pluginPort });
  console.log(
    `LiteLLM plugin "${pluginOptions.name}" listening on http://0.0.0.0:${pluginPort}` +
      (pluginOptions.allowedOrigins.length ? '' : '（未設定 PLUGIN_ALLOWED_ORIGINS，任何網站都能嵌入頁面）'),
  );
} else if (!process.env.PLUGIN_AUTH_KEY?.trim()) {
  console.log('PLUGIN_AUTH_KEY 未設定，不啟動 LiteLLM plugin');
}
