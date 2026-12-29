/* 理財大贏家 — 即時行情中轉站設定
 * 部署完 Cloudflare Worker 後，將您的網址填進下方 workerUrl（例：'https://wealth-winner-live.xxxx.workers.dev'）
 * 儲存後所有手機與電腦打開網頁就會自動連線每 15 秒更新真實盤中報價！
 * （亦可留空，改在手機網頁內的「自選推播 → 盤中即時行情連線」直接貼上設定）
 */
window.WEALTH_LIVE_CONFIG = {
  workerUrl:'https://wealth-winner-live.maylinlu2016.workers.dev/',
  refreshSeconds: 15
};
