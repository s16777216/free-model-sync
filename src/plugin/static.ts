import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** plugin 前端的打包結果（app.js、app.css、assets/*）。抽成介面讓測試不必先打包 */
export interface StaticAssets {
  get(path: string): Promise<{ body: Uint8Array; contentType: string } | null>;
}

const TYPES: Record<string, string> = {
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

/** 只允許這些路徑，避免讀到目錄外的檔案 */
export function isAllowedAssetPath(path: string): boolean {
  return path === 'app.js' || path === 'app.css' || /^assets\/[A-Za-z0-9_-]+\.(woff2|woff)$/.test(path);
}

export function contentTypeFor(path: string): string {
  const ext = path.slice(path.lastIndexOf('.'));
  return TYPES[ext] ?? 'application/octet-stream';
}

/** 從 `npm run build:client` 的輸出目錄讀檔 */
export function fileAssets(dir: string): StaticAssets {
  return {
    async get(path) {
      if (!isAllowedAssetPath(path)) return null;
      try {
        return { body: await readFile(join(dir, path)), contentType: contentTypeFor(path) };
      } catch {
        return null;
      }
    },
  };
}

/** 測試用：記憶體裡的檔案 */
export function memoryAssets(files: Record<string, string>): StaticAssets {
  return {
    async get(path) {
      if (!isAllowedAssetPath(path) || !(path in files)) return null;
      return { body: new TextEncoder().encode(files[path]), contentType: contentTypeFor(path) };
    },
  };
}
