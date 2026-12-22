export type FetchFn = typeof fetch;

export interface HttpOptions {
  fetchFn?: FetchFn;
  timeoutMs?: number;
}

export async function getJson(
  url: string,
  headers: Record<string, string> = {},
  { fetchFn = fetch, timeoutMs = 30_000 }: HttpOptions = {},
): Promise<unknown> {
  const res = await fetchFn(url, {
    headers,
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) {
    throw new Error(`GET ${url} → HTTP ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  return res.json();
}
