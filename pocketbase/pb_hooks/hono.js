// 共用的轉發函式：在 handler 內以 require(`${__hooks}/hono.js`) 載入。
// 檔名不是 .pb.js，所以 PocketBase 不會把它當成 hook 自動執行。

module.exports = {
  /** 帶著內部密鑰把請求轉給內網 Hono，並原樣回傳狀態碼與 JSON */
  forward(e, method, path, body) {
    const base = $os.getenv("HONO_INTERNAL_URL") || "http://127.0.0.1:3000";
    const requestId = e.request.header.get("X-Request-Id") || $security.randomString(16);
    const options = {
      url: `${base}${path}`,
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Webhook-Secret": $os.getenv("INTERNAL_SECRET") || "",
        "X-Request-Id": requestId,
      },
      timeout: 15,
    };
    if (body !== undefined) options.body = JSON.stringify(body);

    try {
      const res = $http.send(options);
      return e.json(res.statusCode, res.json);
    } catch (err) {
      console.error(`[sync][${requestId}] 轉發失敗:`, err);
      return e.json(502, { error: "Bad Gateway", requestId });
    }
  },
};
