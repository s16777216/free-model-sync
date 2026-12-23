// plugin 頁面的進入點：決定語言後掛上 App。
import { render } from 'hono/jsx/dom';
import { App } from './app.js';
import { listenForClaim, readConfig } from './claim.js';
import { loadLang, setLang } from './i18n.js';
import './styles.css';

// 先開始監聽 LiteLLM 的登入訊息，再渲染
listenForClaim(readConfig().allowedOrigins);
setLang(loadLang());
const root = document.getElementById('app');
if (root) render(<App />, root);
