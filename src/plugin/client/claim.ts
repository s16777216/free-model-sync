// LiteLLM 會在 iframe 載入完成（load 事件）時用 postMessage 傳 session claim。
// 元件的 effect 是非同步註冊的，可能錯過這則訊息，所以在進入點同步開始監聽並暫存。

type Listener = (claim: string) => void;

let latest: string | null = null;
let listener: Listener | null = null;

export function listenForClaim(allowedOrigins: string[]) {
  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window.parent) return;
    if (allowedOrigins.length && !allowedOrigins.includes(event.origin)) return;
    const msg = event.data as { type?: unknown; session_claim?: unknown } | null;
    if (!msg || msg.type !== 'litellm-auth' || typeof msg.session_claim !== 'string') return;
    latest = msg.session_claim;
    listener?.(latest);
  });
}

/** 訂閱 claim；已經收到的會立刻交出。回傳取消訂閱的函式 */
export function onClaim(fn: Listener): () => void {
  listener = fn;
  if (latest) fn(latest);
  return () => {
    if (listener === fn) listener = null;
  };
}

export function readConfig(): { allowedOrigins: string[] } {
  try {
    const raw = document.getElementById('plugin-config')?.textContent ?? '{}';
    const parsed = JSON.parse(raw) as { allowedOrigins?: unknown };
    return { allowedOrigins: Array.isArray(parsed.allowedOrigins) ? parsed.allowedOrigins.map(String) : [] };
  } catch {
    return { allowedOrigins: [] };
  }
}
