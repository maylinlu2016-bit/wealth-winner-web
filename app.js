/* 理財大贏家 — 互動控制核心與 HTML5 Canvas 籌碼K線引擎 */

(function () {
  const DATA = window.WEALTH_DATA;

  const LIVE_CFG = window.WEALTH_LIVE_CONFIG || { workerUrl: '', refreshSeconds: 15 };
  const STORAGE_WORKER_KEY = 'wealth_winner_worker_url_v1';

  const state = {
    activeTab: 'overview',
    activeSession: 'intra',
    sectorSort: 'flow',
    highlightedSector: null,
    radarStrategy: 'all',
    radarQuery: '',
    selectedStockCode: '3017',
    timeframe: 'day',
    subchart: 'volume',
    maVisible: { 5: true, 20: true, 60: true },
    hoverIndex: null,
    watchlist: loadWatchlist(),
    live: {
      workerUrl: loadWorkerUrl(),
      refreshSeconds: Math.max(10, Number(LIVE_CFG.refreshSeconds) || 15),
      connected: false,
      paused: false,
      fetching: false,
      lastFetchedAt: '',
      timerId: null
    },
    customQuotes: new Map(),
    lastTickDir: new Map()
  };

  function normalizeWorkerUrl(raw) {
    const clean = String(raw || '').trim().replace(/\/+$/, '');
    if (!clean) return '';
    if (!/^https:\/\/[a-zA-Z0-9._-]+(\/.*)?$/.test(clean) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(clean)) {
      return '';
    }
    return clean;
  }

  function loadWorkerUrl() {
    try {
      const saved = localStorage.getItem(STORAGE_WORKER_KEY);
      if (saved) return normalizeWorkerUrl(saved);
    } catch (_) {}
    return normalizeWorkerUrl(LIVE_CFG.workerUrl || '');
  }

  function saveWorkerUrl(url) {
    const clean = normalizeWorkerUrl(url);
    state.live.workerUrl = clean;
    try {
      if (clean) localStorage.setItem(STORAGE_WORKER_KEY, clean);
      else localStorage.removeItem(STORAGE_WORKER_KEY);
    } catch (_) {}
  }

  function loadWatchlist() {
    try {
      const raw = localStorage.getItem('wealth_winner_watchlist_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (_) {}
    return [
      { code: '3017', breakoutPrice: 700, defensePrice: 650 },
      { code: '3131', breakoutPrice: 1680, defensePrice: 1550 },
      { code: '1519', breakoutPrice: 650, defensePrice: 615 }
    ];
  }

  function saveWatchlist() {
    try {
      localStorage.setItem('wealth_winner_watchlist_v1', JSON.stringify(state.watchlist));
    } catch (_) {}
  }

  async function syncWatchlistFromServer() {
    // 雲端靜態版採純前端唯讀隔離，不呼叫任何後端寫入 API
  }

  async function pushWatchlistToServer() {
    return false;
  }

  function findStockExact(code) {
    return DATA.stocks.find((s) => s.code === code) || null;
  }

  function getStock(code) {
    return findStockExact(code) || DATA.stocks[0];
  }

  function calcChange(stock) {
    const diff = stock.price - stock.prevClose;
    const pct = stock.prevClose ? (diff / stock.prevClose) * 100 : 0;
    return {
      diff,
      pct,
      cls: diff > 0 ? 'up' : diff < 0 ? 'down' : 'flat',
      sign: diff > 0 ? '+' : ''
    };
  }

  function formatNumber(n) {
    return Number(n).toLocaleString('zh-TW');
  }

  function showToast(msg) {
    const el = document.getElementById('appToast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  /* ---------------- LIVE CLOUDFLARE WORKER ENGINE (15s POLLING) ---------------- */
  function updateLiveStatusUI(mode, text) {
    const dot = document.getElementById('liveDot');
    const label = document.getElementById('liveStatusText');
    const btnRef = document.getElementById('btnRefreshNow');
    const btnPause = document.getElementById('btnTogglePause');
    const badge = document.getElementById('liveConnBadge');
    const clearBtn = document.getElementById('btnClearWorker');
    const ribbonTag = document.getElementById('ribbonTag');
    const ribbonText = document.getElementById('demoRibbonText');
    const toolbarBadge = document.getElementById('dataSourceBadge');

    if (dot) {
      dot.className = 'live-dot' + (mode === 'connected' ? ' connected' : mode === 'paused' ? ' paused' : mode === 'error' ? ' error' : '');
    }
    if (label && text) label.textContent = text;

    const hasUrl = Boolean(state.live.workerUrl);
    if (btnRef) btnRef.classList.toggle('hidden', !hasUrl);
    if (btnPause) {
      btnPause.classList.toggle('hidden', !hasUrl);
      btnPause.textContent = state.live.paused ? '▶️' : '⏸️';
      btnPause.title = state.live.paused ? '繼續每 15 秒自動更新' : '暫停自動更新';
    }
    if (clearBtn) clearBtn.classList.toggle('hidden', !hasUrl);

    if (badge) {
      if (mode === 'connected') {
        badge.textContent = `🟢 即時連線中 (${state.live.lastFetchedAt})`;
        badge.className = 'chip-tg num';
      } else if (mode === 'paused') {
        badge.textContent = '⏸️ 已暫停更新';
        badge.className = 'chip-muted';
      } else if (mode === 'error') {
        badge.textContent = '⚠️ 連線失敗';
        badge.className = 'chip-accent';
      } else {
        badge.textContent = '未連線（示範模式）';
        badge.className = 'chip-muted';
      }
    }

    if (mode === 'connected') {
      if (ribbonTag) ribbonTag.textContent = '盤中即時';
      if (ribbonText) ribbonText.textContent = `證交所即時報價（更新 ${state.live.lastFetchedAt}・每 ${state.live.refreshSeconds} 秒）｜歷史K線與分點為示範示意，非投資建議`;
      if (toolbarBadge) toolbarBadge.textContent = `證交所即時連線中 (${state.live.lastFetchedAt})`;
    } else if (!hasUrl) {
      if (ribbonTag) ribbonTag.textContent = '研究示範';
      if (ribbonText) ribbonText.textContent = '目前為示範模擬數據｜僅供量化研究與介面驗證，非投資建議';
      if (toolbarBadge) toolbarBadge.textContent = '示範模擬數據（非即時報價）';
    }
  }

  function applyLivePayload(payload) {
    if (Array.isArray(payload.indices) && payload.indices.length > 0) {
      payload.indices.forEach((idx) => {
        if (idx.code === 'T00' || idx.name.includes('加權')) {
          DATA.market.indices[0].value = idx.price;
          DATA.market.indices[0].change = idx.change;
          DATA.market.indices[0].pct = idx.pct;
          if (idx.time) DATA.market.indices[0].volume = `更新 ${idx.time}`;
        } else if (idx.code === 'O00' || idx.name.includes('櫃買')) {
          DATA.market.indices[1].value = idx.price;
          DATA.market.indices[1].change = idx.change;
          DATA.market.indices[1].pct = idx.pct;
          if (idx.time) DATA.market.indices[1].volume = `更新 ${idx.time}`;
        }
      });
    }

    const byCode = new Map((payload.quotes || []).map((q) => [String(q.code).toUpperCase(), q]));
    state.lastTickDir.clear();

    let liveUp = 0;
    let liveDown = 0;
    let liveFlat = 0;

    DATA.stocks.forEach((s) => {
      const q = byCode.get(s.code);
      if (!q || !q.price) return;
      if (q.price > s.price) state.lastTickDir.set(s.code, 'up');
      else if (q.price < s.price) state.lastTickDir.set(s.code, 'down');

      s.price = q.price;
      if (q.prevClose > 0) s.prevClose = q.prevClose;
      if (q.volumeLots > 0) s.volume = q.volumeLots;
      if (q.name && q.name !== q.code) s.name = q.name;

      // Update latest candle & append real tick to intraday chart
      const lastC = s.candles[s.candles.length - 1];
      if (lastC) {
        lastC.open = q.open || lastC.open;
        lastC.high = Math.max(q.high || q.price, lastC.open, q.price);
        lastC.low = Math.min(q.low || q.price, lastC.open, q.price);
        lastC.close = q.price;
        if (q.volumeLots > 0) lastC.volume = q.volumeLots;
      }
      if (Array.isArray(s.intraday) && q.time) {
        const hhmm = q.time.slice(0, 5);
        const tail = s.intraday[s.intraday.length - 1];
        if (!tail || tail.time !== hhmm) {
          s.intraday.push({ time: hhmm, price: q.price });
          if (s.intraday.length > 60) s.intraday.shift();
        } else {
          tail.price = q.price;
        }
      }

      // Live dynamic signal classification
      const pct = q.pct;
      if (pct > 0) liveUp += 1;
      else if (pct < 0) liveDown += 1;
      else liveFlat += 1;

      const nextStrats = new Set(s.strategies.filter((t) => t === 'trust' || t === 'leader'));
      if (pct >= 3.0) {
        nextStrats.add('breakout');
        s.signalType = 'bull';
        s.signalTitle = `盤中即時急漲 +${pct.toFixed(2)}%`;
      } else if (pct <= -3.0) {
        nextStrats.add('warning');
        s.signalType = 'warn';
        s.signalTitle = `盤中即時轉弱 ${pct.toFixed(2)}%`;
      }
      s.strategies = Array.from(nextStrats);
    });

    // Save all quotes (including user-added custom codes like 2303, 0050)
    byCode.forEach((q, code) => {
      state.customQuotes.set(code, q);
    });

    // Recalculate sector averages from live constituent stocks
    DATA.sectors.forEach((sec) => {
      const members = sec.leaderCodes
        .map((code) => byCode.get(code))
        .filter((q) => q && typeof q.pct === 'number');
      if (members.length > 0) {
        const avg = members.reduce((sum, m) => sum + m.pct, 0) / members.length;
        sec.changePct = Number(avg.toFixed(2));
      }
    });

    if (liveUp + liveDown + liveFlat > 0) {
      DATA.market.breadth = { up: liveUp, flat: liveFlat, down: liveDown };
    }
  }

  async function pollLiveQuotes(isManual) {
    if (!state.live.workerUrl || state.live.fetching) return;
    if (!isManual && (state.live.paused || document.visibilityState === 'hidden')) return;

    const codeSet = new Set(DATA.stocks.map((s) => s.code));
    state.watchlist.forEach((w) => {
      if (w && w.code) codeSet.add(String(w.code).toUpperCase());
    });
    const codesParam = Array.from(codeSet).slice(0, 30).join(',');

    state.live.fetching = true;
    if (isManual) updateLiveStatusUI('connected', '正在向證交所更新即時報價...');

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(new Error('連線逾時，稍後自動重試')), 25000);
    try {
      const bust = Math.floor(Date.now() / 10000);
      const url = `${state.live.workerUrl}/api/quotes?codes=${encodeURIComponent(codesParam)}&indices=1&_t=${bust}`;
      const resp = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const payload = await resp.json();
      if (!payload || !payload.ok) throw new Error((payload && payload.error) || 'Invalid payload');

      state.live.connected = true;
      state.live.lastFetchedAt = payload.fetchedAt || new Date().toTimeString().slice(0, 8);
      applyLivePayload(payload);
      updateLiveStatusUI(
        state.live.paused ? 'paused' : 'connected',
        state.live.paused
          ? `已暫停（最後更新 ${state.live.lastFetchedAt}）`
          : `盤中即時 ${state.live.lastFetchedAt}・每 ${state.live.refreshSeconds} 秒更新`
      );
      renderAll();
      if (isManual) showToast(`✅ 已更新 ${payload.quotes.length} 檔證交所即時報價（${state.live.lastFetchedAt}）`);
    } catch (err) {
      clearTimeout(timeoutId);
      const reason = err && err.name === 'AbortError'
        ? '證交所回應較慢（逾時），15 秒後自動重試'
        : err && err.message
        ? err.message
        : '網路逾時';
      if (!state.live.lastFetchedAt) {
        state.live.connected = false;
        updateLiveStatusUI('error', `即時源連線異常（${reason}）`);
      } else {
        updateLiveStatusUI('paused', `暫時逾時（保留 ${state.live.lastFetchedAt} 報價，自動重試中）`);
      }
      if (isManual) showToast(`⚠️ ${reason}`);
    } finally {
      state.live.fetching = false;
    }
  }

  function startLivePolling() {
    if (state.live.timerId) {
      clearInterval(state.live.timerId);
      state.live.timerId = null;
    }
    const inputEl = document.getElementById('inputWorkerUrl');
    if (inputEl && !inputEl.value && state.live.workerUrl) {
      inputEl.value = state.live.workerUrl;
    }
    if (!state.live.workerUrl) {
      updateLiveStatusUI('idle', '示範模式｜點右側「⚡ 即時源」綁定 Cloudflare 每 15 秒更新');
      return;
    }
    pollLiveQuotes(false);
    state.live.timerId = setInterval(() => pollLiveQuotes(false), state.live.refreshSeconds * 1000);
  }

  /* Optional: Try loading live exported TWSE snapshot JSON if user ran monitor script */
  async function tryLoadRealSnapshot() {
    if (state.live.workerUrl) return;
    try {
      const resp = await fetch('../data/market_snapshot.json', { cache: 'no-store' });
      if (!resp.ok) return;
      const snap = await resp.json();
      if (!snap || !Array.isArray(snap.stocks) || snap.stocks.length === 0) return;

      const byCode = new Map(snap.stocks.map((item) => [String(item.code), item]));
      let updatedCount = 0;
      DATA.stocks.forEach((s) => {
        const live = byCode.get(s.code);
        if (live && typeof live.close === 'number' && live.close > 0) {
          s.price = live.close;
          if (typeof live.prevClose === 'number' && live.prevClose > 0) s.prevClose = live.prevClose;
          if (typeof live.volumeLots === 'number' && live.volumeLots > 0) s.volume = live.volumeLots;
          const lastCandle = s.candles[s.candles.length - 1];
          if (lastCandle) {
            lastCandle.close = live.close;
            lastCandle.open = live.open || lastCandle.open;
            lastCandle.high = Math.max(live.high || live.close, lastCandle.open, live.close);
            lastCandle.low = Math.min(live.low || live.close, lastCandle.open, live.close);
          }
          updatedCount += 1;
        }
      });

      if (updatedCount > 0) {
        const badgeText = `已載入證交所盤後快照（${snap.date || '最新交易日'}）`;
        document.getElementById('dataSourceBadge').textContent = badgeText;
        document.getElementById('demoRibbonText').textContent = `${badgeText}｜K線歷史與分點仍含示範模擬，僅供研究參考`;
        renderAll();
      }
    } catch (_) {
      // No local snapshot present — stay cleanly on built-in demo dataset
    }
  }

  /* ---------------- TAB SWITCHING ---------------- */
  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.tab-panel').forEach((panel) => {
      panel.classList.toggle('active', panel.dataset.tab === tabName);
    });
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.target === tabName);
    });

    if (tabName === 'kline') {
      requestAnimationFrame(() => drawCharts());
    }
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function openStockKline(code) {
    state.selectedStockCode = code;
    state.hoverIndex = null;
    renderKlineSection();
    switchTab('kline');
  }

  /* ---------------- TAB 1: OVERVIEW ---------------- */
  function renderOverview() {
    const m = DATA.market;
    const idxWrap = document.getElementById('indexCards');
    idxWrap.innerHTML = m.indices
      .map((idx) => {
        const cls = idx.change > 0 ? 'up' : idx.change < 0 ? 'down' : 'flat';
        const sign = idx.change > 0 ? '+' : '';
        return `
          <div class="index-card">
            <div class="index-name">
              <span>${idx.name}</span>
              <span class="${cls}">${idx.change >= 0 ? '▲' : '▼'}</span>
            </div>
            <div class="index-value num ${cls}">${idx.value.toLocaleString('zh-TW', { minimumFractionDigits: 2 })}</div>
            <div class="index-change num ${cls}">${sign}${idx.change.toFixed(2)} (${sign}${idx.pct.toFixed(2)}%)</div>
            <div class="index-vol">
              <span>成交量</span>
              <strong class="num">${idx.volume}</strong>
            </div>
          </div>
        `;
      })
      .join('');

    const totalStocks = m.breadth.up + m.breadth.flat + m.breadth.down;
    const upPct = ((m.breadth.up / totalStocks) * 100).toFixed(1);
    const flatPct = ((m.breadth.flat / totalStocks) * 100).toFixed(1);
    const downPct = ((m.breadth.down / totalStocks) * 100).toFixed(1);

    document.getElementById('breadthSummary').textContent =
      m.breadth.up > m.breadth.down ? `偏多格局（漲家數 ${upPct}%）` : `偏空整理（跌家數 ${downPct}%）`;

    document.getElementById('breadthBar').innerHTML = `
      <div class="breadth-seg-up" style="width:${upPct}%"></div>
      <div class="breadth-seg-flat" style="width:${flatPct}%"></div>
      <div class="breadth-seg-down" style="width:${downPct}%"></div>
    `;
    document.getElementById('breadthLegend').innerHTML = `
      <span class="up num">上漲 ${m.breadth.up} 家</span>
      <span class="flat num">平盤 ${m.breadth.flat}</span>
      <span class="down num">下跌 ${m.breadth.down} 家</span>
    `;

    const totalInst = m.institutional.reduce((acc, i) => acc + i.value, 0);
    const maxAbs = Math.max(...m.institutional.map((i) => Math.abs(i.value)), 1);
    const totalChip = document.getElementById('instTotalChip');
    totalChip.textContent = `合計 ${totalInst >= 0 ? '+' : ''}${totalInst.toFixed(1)} 億`;
    totalChip.className = totalInst >= 0 ? 'chip-accent num' : 'chip-muted down num';

    document.getElementById('instBars').innerHTML = m.institutional
      .map((item) => {
        const w = Math.max(8, (Math.abs(item.value) / maxAbs) * 100);
        const cls = item.value >= 0 ? 'up' : 'down';
        const fillCls = item.value >= 0 ? 'up-bg' : 'down-bg';
        return `
          <div class="inst-row">
            <span>${item.name}</span>
            <div class="inst-track"><div class="inst-fill ${fillCls}" style="width:${w}%"></div></div>
            <span class="inst-val num ${cls}">${item.value >= 0 ? '+' : ''}${item.value.toFixed(1)}</span>
          </div>
        `;
      })
      .join('');

    document.getElementById('instInsight').textContent = m.instInsight;

    renderBriefing();

    // Heatmap
    const heatmap = document.getElementById('sectorHeatmap');
    heatmap.innerHTML = DATA.sectors
      .map((sec) => {
        const cls =
          sec.changePct >= 2.5
            ? 'strong-up'
            : sec.changePct >= 0
            ? 'mild-up'
            : sec.changePct <= -2.0
            ? 'strong-down'
            : 'mild-down';
        const txtCls = sec.changePct >= 0 ? 'up' : 'down';
        const sign = sec.changePct >= 0 ? '+' : '';
        return `
          <button type="button" class="heat-tile ${cls}" data-sector="${sec.id}">
            <div class="heat-top">
              <span class="heat-name">${sec.name}</span>
              <span class="heat-pct num ${txtCls}">${sign}${sec.changePct.toFixed(2)}%</span>
            </div>
            <div class="heat-meta">
              <span>資金佔比 <strong class="num">${sec.flowShare}%</strong></span>
              <span class="num">${sec.shareDelta >= 0 ? '+' : ''}${sec.shareDelta}%pt</span>
            </div>
          </button>
        `;
      })
      .join('');

    heatmap.querySelectorAll('.heat-tile').forEach((tile) => {
      tile.addEventListener('click', () => {
        state.highlightedSector = tile.dataset.sector;
        renderSectors();
        switchTab('sectors');
        const target = document.getElementById(`sector-card-${tile.dataset.sector}`);
        if (target) {
          setTimeout(() => target.scrollIntoView({ behavior: 'smooth', block: 'center' }), 80);
        }
      });
    });
  }

  function renderBriefing() {
    const b = DATA.market.briefings[state.activeSession];
    const box = document.getElementById('briefingBox');
    box.innerHTML = `
      <div class="briefing-tag-row">
        ${b.tags.map((t) => `<span class="briefing-pill">${t}</span>`).join('')}
      </div>
      <ul class="briefing-list">
        ${b.bullets.map((line) => `<li>${line}</li>`).join('')}
      </ul>
    `;
  }

  /* ---------------- TAB 2: SECTORS ---------------- */
  function renderSectors() {
    const sorted = [...DATA.sectors].sort((a, b) => {
      if (state.sectorSort === 'change') return b.changePct - a.changePct;
      if (state.sectorSort === 'share') return b.flowShare - a.flowShare;
      return b.netFlowBillion - a.netFlowBillion;
    });

    const container = document.getElementById('sectorList');
    container.innerHTML = sorted
      .map((sec) => {
        const isUp = sec.changePct >= 0;
        const pctCls = isUp ? 'up' : 'down';
        const sign = isUp ? '+' : '';
        const tagStyle = isUp ? 'sig-bull' : 'sig-warn';
        const hi = state.highlightedSector === sec.id ? 'highlighted' : '';

        const leadersHtml = sec.leaderCodes
          .map((code) => {
            const st = getStock(code);
            const ch = calcChange(st);
            return `
              <button type="button" class="leader-chip" data-code="${st.code}">
                <div class="leader-chip-name">
                  <span>${st.name}</span>
                  <span class="${ch.cls} num">${ch.sign}${ch.pct.toFixed(1)}%</span>
                </div>
                <div class="leader-chip-sub">
                  <span class="num">${st.code}</span>
                  <span class="num">${st.price.toFixed(1)}</span>
                </div>
              </button>
            `;
          })
          .join('');

        return `
          <article class="sector-card ${hi}" id="sector-card-${sec.id}">
            <div class="sector-header">
              <div class="sector-title-row">
                <span class="sector-name">${sec.name}</span>
                <span class="sector-tag ${tagStyle}">${sec.instTag}</span>
              </div>
              <div class="price-big num ${pctCls}">${sign}${sec.changePct.toFixed(2)}%</div>
            </div>
            <div class="sector-metrics">
              <div>
                <span class="metric-label">成交比重</span>
                <span class="metric-val num">${sec.flowShare.toFixed(1)}%</span>
              </div>
              <div>
                <span class="metric-label">較昨日比重</span>
                <span class="metric-val num ${sec.shareDelta >= 0 ? 'up' : 'down'}">${sec.shareDelta >= 0 ? '+' : ''}${sec.shareDelta.toFixed(1)}%pt</span>
              </div>
              <div>
                <span class="metric-label">模擬資金淨流</span>
                <span class="metric-val num ${sec.netFlowBillion >= 0 ? 'up' : 'down'}">${sec.netFlowBillion >= 0 ? '+' : ''}${sec.netFlowBillion.toFixed(1)}億</span>
              </div>
            </div>
            <div class="leader-chips">${leadersHtml}</div>
          </article>
        `;
      })
      .join('');

    container.querySelectorAll('.leader-chip').forEach((btn) => {
      btn.addEventListener('click', () => openStockKline(btn.dataset.code));
    });
  }

  /* ---------------- TAB 3: RADAR ---------------- */
  function renderRadar() {
    const q = state.radarQuery.trim().toLowerCase();
    const signalStocks = DATA.stocks.filter((s) => s.strategies.length > 0);
    document.getElementById('radarNavBadge').textContent = String(signalStocks.length);

    const filtered = signalStocks.filter((s) => {
      const stratOk = state.radarStrategy === 'all' || s.strategies.includes(state.radarStrategy);
      const qOk =
        !q ||
        s.code.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.sectorName.toLowerCase().includes(q);
      return stratOk && qOk;
    });

    document.getElementById('radarCountLabel').textContent = `共篩選 ${filtered.length} 檔符合條件`;

    const container = document.getElementById('radarList');
    if (filtered.length === 0) {
      container.innerHTML = `<div class="empty-state">找不到符合條件的示範個股，請切換策略或清除搜尋關鍵字。</div>`;
      return;
    }

    container.innerHTML = filtered
      .map((st) => {
        const ch = calcChange(st);
        const isStarred = state.watchlist.some((w) => w.code === st.code);
        const sigCls = st.signalType === 'warn' ? 'sig-warn' : 'sig-bull';

        return `
          <article class="radar-card">
            <div class="radar-top">
              <div class="stock-id-block">
                <div class="stock-title-line">
                  <span class="stock-name">${st.name}</span>
                  <span class="stock-code num">${st.code}</span>
                </div>
                <span class="stock-sector-mini">${st.sectorName} ・ 成交 ${formatNumber(st.volume)} 張</span>
              </div>
              <div class="price-block">
                <div class="price-big num ${ch.cls}">${st.price.toFixed(1)}</div>
                <div class="price-pct num ${ch.cls}">${ch.sign}${ch.diff.toFixed(1)} (${ch.sign}${ch.pct.toFixed(2)}%)</div>
              </div>
            </div>

            <div class="signal-badges">
              <span class="sig-badge ${sigCls}">${st.signalType === 'warn' ? '⚠️' : '▲'} ${st.signalTitle}</span>
              <span class="sig-badge sig-gold num">量比 ${st.volRatio.toFixed(2)}x</span>
              <span class="chip-muted">${st.instStreak}</span>
            </div>

            <div class="condition-box">
              ${st.conditions.map((c) => `• ${c}`).join('<br>')}
            </div>

            <div class="card-action-row">
              <button type="button" class="btn-action primary" data-act="kline" data-code="${st.code}">🕯️ 看籌碼K線</button>
              <button type="button" class="btn-action ${isStarred ? 'starred' : ''}" data-act="watch" data-code="${st.code}">
                ${isStarred ? '★ 已在自選' : '☆ 加入自選'}
              </button>
              <button type="button" class="btn-action tg" data-act="tg" data-code="${st.code}">✈️ TG推播預覽</button>
            </div>
          </article>
        `;
      })
      .join('');

    container.querySelectorAll('.btn-action').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.dataset.code;
        const act = btn.dataset.act;
        if (act === 'kline') {
          openStockKline(code);
        } else if (act === 'watch') {
          toggleWatchlist(code);
        } else if (act === 'tg') {
          previewTelegramForStock(code, true);
        }
      });
    });
  }

  function toggleWatchlist(code) {
    const cleanCode = String(code).trim().toUpperCase();
    const idx = state.watchlist.findIndex((w) => w.code === cleanCode);
    const st = findStockExact(cleanCode);
    const displayName = st ? `${st.name} (${st.code})` : cleanCode;
    if (idx >= 0) {
      state.watchlist.splice(idx, 1);
      pushWatchlistToServer({ action: 'remove', code: cleanCode });
      showToast(`已將 ${displayName} 移出自選監控`);
    } else {
      const bp = st ? Number((st.price * 1.03).toFixed(1)) : 0;
      const dp = st ? Number((st.price * 0.96).toFixed(1)) : 0;
      state.watchlist.unshift({
        code: cleanCode,
        breakoutPrice: bp,
        defensePrice: dp,
        note: st ? st.name : '自訂代號'
      });
      pushWatchlistToServer({ action: 'add', code: cleanCode, breakoutPrice: bp, defensePrice: dp, note: st ? st.name : '網頁新增' });
      showToast(`已將 ${displayName} 加入自選監控`);
    }
    saveWatchlist();
    renderRadar();
    renderKlineSection();
    renderAlerts();
  }

  /* ---------------- TAB 4: K-LINE & CHIPS ---------------- */
  function renderKlineSection() {
    const stock = getStock(state.selectedStockCode);
    const ch = calcChange(stock);
    const isStarred = state.watchlist.some((w) => w.code === stock.code);

    // Stock selector strip
    const strip = document.getElementById('klineStockStrip');
    strip.innerHTML = DATA.stocks
      .map((s) => {
        const sc = calcChange(s);
        return `
          <button type="button" class="strip-chip ${s.code === stock.code ? 'active' : ''}" data-code="${s.code}">
            <span>${s.name}</span>
            <span class="num ${sc.cls}">${sc.sign}${sc.pct.toFixed(1)}%</span>
          </button>
        `;
      })
      .join('');

    strip.querySelectorAll('.strip-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedStockCode = btn.dataset.code;
        state.hoverIndex = null;
        renderKlineSection();
        drawCharts();
      });
    });

    // Quote header
    const last = stock.candles[stock.candles.length - 1];
    const amp = (((last.high - last.low) / stock.prevClose) * 100).toFixed(2);
    document.getElementById('klineQuoteCard').innerHTML = `
      <div class="quote-top">
        <div>
          <div class="stock-title-line">
            <span class="stock-name">${stock.name}</span>
            <span class="stock-code num">${stock.code}</span>
            <span class="sig-badge ${stock.signalType === 'warn' ? 'sig-warn' : 'sig-bull'}">${stock.signalTitle}</span>
          </div>
          <div class="stock-sector-mini">${stock.sectorName} ・ ${stock.instStreak}</div>
        </div>
        <div class="price-block">
          <div class="price-big num ${ch.cls}">${stock.price.toFixed(1)}</div>
          <div class="price-pct num ${ch.cls}">${ch.sign}${ch.diff.toFixed(1)} (${ch.sign}${ch.pct.toFixed(2)}%)</div>
        </div>
      </div>
      <div class="quote-grid">
        <div><span class="metric-label">開盤</span><span class="metric-val num">${last.open.toFixed(1)}</span></div>
        <div><span class="metric-label">最高</span><span class="metric-val num up">${last.high.toFixed(1)}</span></div>
        <div><span class="metric-label">最低</span><span class="metric-val num down">${last.low.toFixed(1)}</span></div>
        <div><span class="metric-label">振幅 / 量比</span><span class="metric-val num">${amp}% / ${stock.volRatio}x</span></div>
      </div>
      <div class="card-action-row" style="margin-top:10px;">
        <button type="button" class="btn-action ${isStarred ? 'starred' : ''}" id="btnKlineWatch">
          ${isStarred ? '★ 已在自選監控' : '☆ 加入自選監控'}
        </button>
        <button type="button" class="btn-action tg" id="btnKlineTg">✈️ 預覽此股 TG 推播</button>
      </div>
    `;

    document.getElementById('btnKlineWatch').addEventListener('click', () => toggleWatchlist(stock.code));
    document.getElementById('btnKlineTg').addEventListener('click', () => previewTelegramForStock(stock.code, true));

    // Health grid
    const h = stock.health;
    const avgScore = Math.round((h.trend.score + h.volume.score + h.inst.score + h.chip.score) / 4);
    const totalBadge = document.getElementById('healthTotalBadge');
    totalBadge.textContent = `綜合評分 ${avgScore} / 100`;
    totalBadge.className = avgScore >= 70 ? 'chip-accent num' : 'chip-muted down num';

    const items = [
      { label: '價格趨勢', ...h.trend },
      { label: '量能動能', ...h.volume },
      { label: '法人態度', ...h.inst },
      { label: '籌碼集中', ...h.chip }
    ];
    document.getElementById('healthGrid').innerHTML = items
      .map((it) => {
        const barColor = it.score >= 75 ? 'var(--tw-up)' : it.score >= 55 ? 'var(--accent-gold)' : 'var(--tw-down)';
        return `
          <div class="health-item">
            <div class="health-top">
              <strong>${it.label}</strong>
              <span class="num" style="color:${barColor};font-weight:800;">${it.score}</span>
            </div>
            <div class="health-bar"><div class="health-fill" style="width:${it.score}%;background:${barColor}"></div></div>
            <div class="health-desc">${it.desc}</div>
          </div>
        `;
      })
      .join('');
    document.getElementById('healthSummary').textContent = stock.healthSummary;

    // Broker table
    document.getElementById('brokerTable').innerHTML = `
      <div class="broker-col">
        <div class="broker-col-title up">買超前 5 大分點（張）</div>
        ${stock.brokersBuy
          .map(
            (b) => `
            <div class="broker-row">
              <span>${b.name}${b.dayTrade ? '<span class="daytrade-tag">隔日沖</span>' : ''}</span>
              <strong class="up num">${b.net}</strong>
            </div>`
          )
          .join('')}
      </div>
      <div class="broker-col">
        <div class="broker-col-title down">賣超前 5 大分點（張）</div>
        ${stock.brokersSell
          .map(
            (b) => `
            <div class="broker-row">
              <span>${b.name}${b.dayTrade ? '<span class="daytrade-tag">隔日沖</span>' : ''}</span>
              <strong class="down num">${b.net}</strong>
            </div>`
          )
          .join('')}
      </div>
    `;
  }

  function computeSeries(stock) {
    if (state.timeframe === 'week') {
      const weeks = [];
      for (let i = 0; i < stock.candles.length; i += 5) {
        const chunk = stock.candles.slice(i, i + 5);
        if (chunk.length === 0) continue;
        weeks.push({
          date: chunk[chunk.length - 1].date,
          open: chunk[0].open,
          close: chunk[chunk.length - 1].close,
          high: Math.max(...chunk.map((c) => c.high)),
          low: Math.min(...chunk.map((c) => c.low)),
          volume: chunk.reduce((a, c) => a + c.volume, 0),
          foreign: chunk.reduce((a, c) => a + c.foreign, 0),
          trust: chunk.reduce((a, c) => a + c.trust, 0),
          dealer: chunk.reduce((a, c) => a + c.dealer, 0),
          mainForce: chunk.reduce((a, c) => a + c.mainForce, 0),
          signal: chunk.some((c) => c.signal === 'warn')
            ? 'warn'
            : chunk.some((c) => c.signal === 'bull')
            ? 'bull'
            : null
        });
      }
      return weeks;
    }
    return stock.candles;
  }

  function calcMA(series, period) {
    return series.map((_, i) => {
      if (i < period - 1) return null;
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) sum += series[j].close;
      return sum / period;
    });
  }

  function setupCanvas(canvas, cssHeight) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = canvas.parentElement.clientWidth || 360;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(cssHeight * dpr);
    canvas.style.height = `${cssHeight}px`;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width, height: cssHeight };
  }

  function drawCharts() {
    const stock = getStock(state.selectedStockCode);
    const mainCanvas = document.getElementById('klineCanvas');
    const subCanvas = document.getElementById('subCanvas');
    if (!mainCanvas || !subCanvas) return;

    const { ctx, width, height } = setupCanvas(mainCanvas, 260);
    const subSetup = setupCanvas(subCanvas, 112);

    ctx.clearRect(0, 0, width, height);
    subSetup.ctx.clearRect(0, 0, subSetup.width, subSetup.height);

    if (state.timeframe === 'intraday') {
      drawIntradayChart(ctx, width, height, stock);
      drawSubChart(subSetup.ctx, subSetup.width, subSetup.height, stock.candles.slice(-24));
      updateReadoutIntraday(stock);
      return;
    }

    const series = computeSeries(stock);
    const pad = { top: 22, right: 54, bottom: 22, left: 10 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const ma5 = calcMA(series, 5);
    const ma20 = calcMA(series, 20);
    const ma60 = calcMA(series, 60);

    let minP = Infinity;
    let maxP = -Infinity;
    series.forEach((c) => {
      if (c.low < minP) minP = c.low;
      if (c.high > maxP) maxP = c.high;
    });
    const marginP = (maxP - minP) * 0.1 || 1;
    minP -= marginP;
    maxP += marginP;

    const yFor = (p) => pad.top + ((maxP - p) / (maxP - minP)) * plotH;
    const stepX = plotW / series.length;
    const xFor = (i) => pad.left + stepX * i + stepX / 2;

    // Horizontal grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#64748b';
    for (let g = 0; g <= 4; g++) {
      const y = pad.top + (plotH / 4) * g;
      const val = maxP - ((maxP - minP) / 4) * g;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(width - pad.right, y);
      ctx.stroke();
      ctx.fillText(val.toFixed(1), width - pad.right + 5, y + 3);
    }

    // Candlesticks
    const candleW = Math.max(3, Math.min(11, stepX * 0.62));
    series.forEach((c, i) => {
      const x = xFor(i);
      const isUp = c.close >= c.open;
      const color = isUp ? '#ff4d5a' : '#00c896';
      const yHigh = yFor(c.high);
      const yLow = yFor(c.low);
      const yOpen = yFor(c.open);
      const yClose = yFor(c.close);

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(x, yHigh);
      ctx.lineTo(x, yLow);
      ctx.stroke();

      ctx.fillStyle = color;
      const top = Math.min(yOpen, yClose);
      const bodyH = Math.max(1.5, Math.abs(yClose - yOpen));
      ctx.fillRect(x - candleW / 2, top, candleW, bodyH);

      // Signal Marker
      if (c.signal === 'bull') {
        ctx.fillStyle = '#f5b841';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('▲', x, Math.min(height - pad.bottom - 2, yLow + 13));
        ctx.textAlign = 'left';
      } else if (c.signal === 'warn') {
        ctx.fillStyle = '#00c896';
        ctx.font = 'bold 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('▼', x, Math.max(pad.top + 10, yHigh - 5));
        ctx.textAlign = 'left';
      }
    });

    // Moving Averages
    const drawMA = (arr, color) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let started = false;
      arr.forEach((v, i) => {
        if (v === null) return;
        const x = xFor(i);
        const y = yFor(v);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      });
      ctx.stroke();
    };

    if (state.maVisible[5]) drawMA(ma5, '#f5b841');
    if (state.maVisible[20]) drawMA(ma20, '#38bdf8');
    if (state.maVisible[60]) drawMA(ma60, '#c084fc');

    // X-axis date ticks
    ctx.fillStyle = '#64748b';
    ctx.font = '10px sans-serif';
    const tickCount = 4;
    for (let t = 0; t < tickCount; t++) {
      const idx = Math.floor((t / (tickCount - 1)) * (series.length - 1));
      ctx.fillText(series[idx].date, Math.max(6, xFor(idx) - 14), height - 5);
    }

    // Hover Crosshair
    const activeIdx = state.hoverIndex !== null ? Math.min(series.length - 1, Math.max(0, state.hoverIndex)) : series.length - 1;
    if (state.hoverIndex !== null) {
      const hx = xFor(activeIdx);
      const hy = yFor(series[activeIdx].close);
      ctx.strokeStyle = 'rgba(245, 184, 65, 0.55)';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(hx, pad.top);
      ctx.lineTo(hx, height - pad.bottom);
      ctx.moveTo(pad.left, hy);
      ctx.lineTo(width - pad.right, hy);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    const cur = series[activeIdx];
    const cCls = cur.close >= cur.open ? 'up' : 'down';
    const sigTxt =
      cur.signal === 'bull'
        ? '<span style="color:#f5b841;font-weight:700;">▲ 起漲條件</span>'
        : cur.signal === 'warn'
        ? '<span style="color:#00c896;font-weight:700;">▼ 警戒條件</span>'
        : '';

    document.getElementById('crosshairReadout').innerHTML = `
      <span class="num"><strong>${cur.date}</strong></span>
      <span class="num">開 ${cur.open.toFixed(1)}</span>
      <span class="num">高 ${cur.high.toFixed(1)}</span>
      <span class="num">低 ${cur.low.toFixed(1)}</span>
      <span class="num ${cCls}"><strong>收 ${cur.close.toFixed(1)}</strong></span>
      <span class="num">量 ${formatNumber(cur.volume)}</span>
      ${sigTxt}
    `;

    drawSubChart(subSetup.ctx, subSetup.width, subSetup.height, series, state.hoverIndex);
  }

  function drawIntradayChart(ctx, width, height, stock) {
    const pts = stock.intraday;
    const pad = { top: 20, right: 54, bottom: 22, left: 10 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;

    const prices = pts.map((p) => p.price).concat([stock.prevClose]);
    let minP = Math.min(...prices);
    let maxP = Math.max(...prices);
    const padP = (maxP - minP) * 0.18 || 1;
    minP -= padP;
    maxP += padP;

    const yFor = (p) => pad.top + ((maxP - p) / (maxP - minP)) * plotH;
    const xFor = (i) => pad.left + (i / (pts.length - 1)) * plotW;

    // PrevClose baseline
    const baseY = yFor(stock.prevClose);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pad.left, baseY);
    ctx.lineTo(width - pad.right, baseY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px sans-serif';
    ctx.fillText(`昨收 ${stock.prevClose.toFixed(1)}`, width - pad.right + 4, baseY + 3);

    // Price line + fill
    const isUp = stock.price >= stock.prevClose;
    const strokeColor = isUp ? '#ff4d5a' : '#00c896';

    ctx.beginPath();
    pts.forEach((pt, i) => {
      const x = xFor(i);
      const y = yFor(pt.price);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = strokeColor;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.lineTo(xFor(pts.length - 1), height - pad.bottom);
    ctx.lineTo(xFor(0), height - pad.bottom);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, pad.top, 0, height - pad.bottom);
    grad.addColorStop(0, isUp ? 'rgba(255, 77, 90, 0.28)' : 'rgba(0, 200, 150, 0.28)');
    grad.addColorStop(1, 'rgba(11, 14, 20, 0.01)');
    ctx.fillStyle = grad;
    ctx.fill();

    // Time labels
    ctx.fillStyle = '#64748b';
    ['09:00', '10:30', '12:00', '13:30'].forEach((label, idx) => {
      const x = pad.left + (idx / 3) * (plotW - 28);
      ctx.fillText(label, x, height - 5);
    });
  }

  function updateReadoutIntraday(stock) {
    const ch = calcChange(stock);
    document.getElementById('crosshairReadout').innerHTML = `
      <span><strong>當日走勢模擬（09:00–13:30）</strong></span>
      <span class="num ${ch.cls}">現價 ${stock.price.toFixed(1)} (${ch.sign}${ch.pct.toFixed(2)}%)</span>
      <span class="num">昨收 ${stock.prevClose.toFixed(1)}</span>
    `;
  }

  function drawSubChart(ctx, width, height, series, hoverIdx) {
    const pad = { top: 10, right: 54, bottom: 14, left: 10 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const stepX = plotW / series.length;
    const barW = Math.max(2.5, Math.min(10, stepX * 0.62));
    const legend = document.getElementById('chartLegendRow');

    if (state.subchart === 'volume') {
      const maxV = Math.max(...series.map((s) => s.volume), 1);
      series.forEach((s, i) => {
        const x = pad.left + stepX * i + stepX / 2;
        const h = (s.volume / maxV) * plotH;
        ctx.fillStyle = s.close >= s.open ? 'rgba(255, 77, 90, 0.78)' : 'rgba(0, 200, 150, 0.78)';
        ctx.fillRect(x - barW / 2, pad.top + plotH - h, barW, h);
      });
      ctx.fillStyle = '#64748b';
      ctx.font = '10px sans-serif';
      ctx.fillText(`${formatNumber(maxV)}張`, width - pad.right + 4, pad.top + 8);
      legend.innerHTML = `<span class="up">■ 紅K量</span><span class="down">■ 綠K量</span><span style="color:#f5b841;">▲ 起漲訊號</span><span class="down">▼ 警戒訊號</span>`;
    } else {
      const values = series.map((s) => (state.subchart === 'inst' ? s.foreign + s.trust + s.dealer : s.mainForce));
      const maxAbs = Math.max(...values.map((v) => Math.abs(v)), 1);
      const midY = pad.top + plotH / 2;

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      ctx.beginPath();
      ctx.moveTo(pad.left, midY);
      ctx.lineTo(width - pad.right, midY);
      ctx.stroke();

      values.forEach((v, i) => {
        const x = pad.left + stepX * i + stepX / 2;
        const h = (Math.abs(v) / maxAbs) * (plotH / 2);
        ctx.fillStyle = v >= 0 ? '#ff4d5a' : '#00c896';
        if (v >= 0) ctx.fillRect(x - barW / 2, midY - h, barW, h);
        else ctx.fillRect(x - barW / 2, midY, barW, h);
      });

      ctx.fillStyle = '#64748b';
      ctx.font = '10px sans-serif';
      ctx.fillText(`+${formatNumber(maxAbs)}`, width - pad.right + 4, pad.top + 8);
      ctx.fillText(`-${formatNumber(maxAbs)}`, width - pad.right + 4, height - pad.bottom);

      const lastIdx = hoverIdx !== null && hoverIdx < series.length ? hoverIdx : series.length - 1;
      const cur = series[lastIdx];
      if (state.subchart === 'inst') {
        legend.innerHTML = `
          <span>三大法人（張）：</span>
          <span class="${cur.foreign >= 0 ? 'up' : 'down'} num">外資 ${cur.foreign >= 0 ? '+' : ''}${cur.foreign}</span>
          <span class="${cur.trust >= 0 ? 'up' : 'down'} num">投信 ${cur.trust >= 0 ? '+' : ''}${cur.trust}</span>
          <span class="${cur.dealer >= 0 ? 'up' : 'down'} num">自營 ${cur.dealer >= 0 ? '+' : ''}${cur.dealer}</span>
        `;
      } else {
        legend.innerHTML = `
          <span>主力買賣超（張）：</span>
          <span class="${cur.mainForce >= 0 ? 'up' : 'down'} num"><strong>${cur.mainForce >= 0 ? '+' : ''}${cur.mainForce}</strong></span>
          <span>（示範模擬籌碼）</span>
        `;
      }
    }
  }

  function bindCanvasInteraction() {
    const canvas = document.getElementById('klineCanvas');
    const handlePointer = (clientX) => {
      if (state.timeframe === 'intraday') return;
      const rect = canvas.getBoundingClientRect();
      const x = clientX - rect.left;
      const stock = getStock(state.selectedStockCode);
      const series = computeSeries(stock);
      const padLeft = 10;
      const padRight = 54;
      const plotW = rect.width - padLeft - padRight;
      if (plotW <= 0) return;
      const ratio = (x - padLeft) / plotW;
      const idx = Math.floor(ratio * series.length);
      if (idx >= 0 && idx < series.length) {
        state.hoverIndex = idx;
        drawCharts();
      }
    };

    canvas.addEventListener('mousemove', (e) => handlePointer(e.clientX));
    canvas.addEventListener('mouseleave', () => {
      state.hoverIndex = null;
      drawCharts();
    });
    canvas.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches && e.touches[0]) handlePointer(e.touches[0].clientX);
      },
      { passive: true }
    );
  }

  /* ---------------- TAB 5: WATCHLIST & TELEGRAM ---------------- */
  function renderAlerts() {
    document.getElementById('watchlistCount').textContent = `${state.watchlist.length} 檔`;
    const container = document.getElementById('watchlistContainer');

    if (state.watchlist.length === 0) {
      container.innerHTML = `<div class="empty-state">目前沒有自選股，請在上方輸入 4 碼台股代號加入監控。</div>`;
    } else {
      container.innerHTML = state.watchlist
        .map((item) => {
          const st = findStockExact(item.code);
          const cq = state.customQuotes.get(item.code);
          const livePrice = st ? st.price : cq ? cq.price : 0;
          const liveName = st ? st.name : cq ? cq.name : item.note || '自訂監控股';
          const ch = st
            ? calcChange(st)
            : cq
            ? {
                diff: cq.change,
                pct: cq.pct,
                cls: cq.change > 0 ? 'up' : cq.change < 0 ? 'down' : 'flat',
                sign: cq.change > 0 ? '+' : ''
              }
            : null;

          let alertHitHtml = '';
          if (livePrice > 0 && item.breakoutPrice > 0 && livePrice >= item.breakoutPrice) {
            alertHitHtml = `<span class="sig-badge sig-bull" style="margin-left:5px;">🎯 達突破價</span>`;
          } else if (livePrice > 0 && item.defensePrice > 0 && livePrice <= item.defensePrice) {
            alertHitHtml = `<span class="sig-badge sig-warn" style="margin-left:5px;">🛡️ 觸防守價</span>`;
          }

          const tickDir = state.lastTickDir.get(item.code);
          const flashCls = tickDir === 'up' ? 'tick-flash-up' : tickDir === 'down' ? 'tick-flash-down' : '';

          const titleHtml = ch
            ? `<strong>${liveName}</strong> <span class="stock-code num">${item.code}</span>
               <span class="num ${ch.cls}" style="margin-left:6px;font-weight:700;">${livePrice.toFixed(1)} (${ch.sign}${ch.pct.toFixed(2)}%)</span>${alertHitHtml}`
            : `<strong>${liveName}</strong> <span class="stock-code num">${item.code}</span>
               <span class="chip-tg" style="margin-left:6px;">${state.live.workerUrl ? '待更新報價' : '尚未連即時源'}</span>`;
          const actionBtn = st
            ? `<button type="button" class="btn-action primary" data-open-kline="${st.code}" style="padding:7px 10px;">看K線</button>`
            : `<button type="button" class="btn-action" disabled style="padding:7px 10px;opacity:0.7;">${cq ? `量 ${formatNumber(cq.volumeLots)}張` : '自訂監控'}</button>`;
          return `
            <div class="watch-card ${flashCls}">
              <div class="watch-top">
                <div>${titleHtml}</div>
                <button type="button" class="btn-close-modal" data-remove="${item.code}" aria-label="移除自選">✕</button>
              </div>
              <div class="watch-alert-inputs">
                <div class="mini-field">
                  <label>突破通知價（元）</label>
                  <input type="number" step="0.5" value="${item.breakoutPrice || ''}" placeholder="未設" data-field="breakoutPrice" data-code="${item.code}" />
                </div>
                <div class="mini-field">
                  <label>防守警戒價（元）</label>
                  <input type="number" step="0.5" value="${item.defensePrice || ''}" placeholder="未設" data-field="defensePrice" data-code="${item.code}" />
                </div>
                ${actionBtn}
              </div>
            </div>
          `;
        })
        .join('');

      container.querySelectorAll('[data-remove]').forEach((btn) => {
        btn.addEventListener('click', () => toggleWatchlist(btn.dataset.remove));
      });
      container.querySelectorAll('[data-open-kline]').forEach((btn) => {
        btn.addEventListener('click', () => openStockKline(btn.dataset.openKline));
      });
      container.querySelectorAll('input[data-field]').forEach((input) => {
        input.addEventListener('change', () => {
          const item = state.watchlist.find((w) => w.code === input.dataset.code);
          if (item) {
            item[input.dataset.field] = Number(input.value) || 0;
            saveWatchlist();
            pushWatchlistToServer({
              action: 'add',
              code: item.code,
              breakoutPrice: item.breakoutPrice,
              defensePrice: item.defensePrice,
              note: item.note || ''
            });
            showToast(`已更新 ${item.code} 的監控價位並同步清單`);
          }
        });
      });
    }

    // Telegram select dropdown
    const sel = document.getElementById('tgStockSelect');
    const prevVal = sel.value || state.selectedStockCode;
    sel.innerHTML = DATA.stocks
      .map((s) => `<option value="${s.code}">${s.code} ${s.name}（${s.signalTitle}）</option>`)
      .join('');
    sel.value = DATA.stocks.some((s) => s.code === prevVal) ? prevVal : DATA.stocks[0].code;
    renderTelegramPreview(sel.value);
  }

  function renderTelegramPreview(code) {
    const st = getStock(code);
    const ch = calcChange(st);
    const emoji = st.signalType === 'warn' ? '⚠️' : '🚀';
    const header = st.signalType === 'warn' ? '【理財大贏家・風險警戒條件】' : '【理財大贏家・起漲條件觸發】';
    const now = new Date();
    const ts = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    document.getElementById('tgChatPreview').innerHTML = `
      <div class="tg-bubble">
        <div class="tg-bot-name">
          <span>🤖 理財大贏家監控機器人 (@WealthWinnerBot)</span>
          <span class="num">${ts}</span>
        </div>
        <div><strong>${emoji} ${header}</strong></div>
        <div style="margin-top:4px;">
          標的：<strong>${st.name} (${st.code})</strong>｜族群：${st.sectorName}<br>
          參考價：<strong class="${ch.cls} num">${st.price.toFixed(1)}</strong>（${ch.sign}${ch.pct.toFixed(2)}%）｜量比：<strong class="num">${st.volRatio.toFixed(2)}x</strong><br>
          法人動向：${st.instStreak}
        </div>
        <div style="margin-top:6px;">
          <strong>符合條件：</strong><br>
          ${st.conditions.map((c) => `• ${c}`).join('<br>')}
        </div>
        <div style="margin-top:7px;font-size:11px;color:#94a3b8;border-top:1px solid rgba(255,255,255,0.08);padding-top:5px;">
          ※ 本通知為個人研究用公開條件篩選示意，非投資建議，投資請獨立判斷自負風險。
        </div>
      </div>
    `;
  }

  function previewTelegramForStock(code, jumpToTab) {
    const sel = document.getElementById('tgStockSelect');
    if (sel) sel.value = code;
    renderTelegramPreview(code);
    if (jumpToTab) {
      switchTab('alerts');
      setTimeout(() => {
        const card = document.querySelector('.tg-card');
        if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    }
    showToast(`已生成 ${getStock(code).name} Telegram 訊號卡預覽`);
  }

  /* ---------------- QUICK SEARCH MODAL ---------------- */
  function openSearchModal() {
    const modal = document.getElementById('searchModal');
    modal.classList.remove('hidden');
    const input = document.getElementById('modalSearchInput');
    input.value = '';
    renderSearchModalResults('');
    setTimeout(() => input.focus(), 50);
  }

  function closeSearchModal() {
    document.getElementById('searchModal').classList.add('hidden');
  }

  function renderSearchModalResults(query) {
    const q = query.trim().toLowerCase();
    const list = DATA.stocks.filter(
      (s) => !q || s.code.includes(q) || s.name.toLowerCase().includes(q) || s.sectorName.toLowerCase().includes(q)
    );
    const wrap = document.getElementById('modalSearchResults');
    if (list.length === 0) {
      wrap.innerHTML = `<div class="empty-state">查無符合「${query}」的示範標的</div>`;
      return;
    }
    wrap.innerHTML = list
      .map((s) => {
        const ch = calcChange(s);
        return `
          <button type="button" class="search-result-item" data-code="${s.code}">
            <div>
              <strong>${s.name}</strong> <span class="stock-code num">${s.code}</span>
              <div class="stock-sector-mini">${s.sectorName} ・ ${s.signalTitle}</div>
            </div>
            <div class="price-block">
              <div class="num ${ch.cls}" style="font-weight:800;">${s.price.toFixed(1)}</div>
              <div class="num ${ch.cls}" style="font-size:11px;">${ch.sign}${ch.pct.toFixed(2)}%</div>
            </div>
          </button>
        `;
      })
      .join('');

    wrap.querySelectorAll('.search-result-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeSearchModal();
        openStockKline(btn.dataset.code);
      });
    });
  }

  /* ---------------- INIT & EVENTS ---------------- */
  function renderAll() {
    renderOverview();
    renderSectors();
    renderRadar();
    renderKlineSection();
    renderAlerts();
    if (state.activeTab === 'kline') drawCharts();
  }

  function initEvents() {
    // Bottom navigation
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.target));
    });

    // Desktop preview mode toggle
    const btnMob = document.getElementById('btnModeMobile');
    const btnDesk = document.getElementById('btnModeDesktop');
    btnMob.addEventListener('click', () => {
      document.body.classList.remove('mode-desktop');
      document.body.classList.add('mode-mobile');
      btnMob.classList.add('active');
      btnDesk.classList.remove('active');
      btnMob.setAttribute('aria-pressed', 'true');
      btnDesk.setAttribute('aria-pressed', 'false');
      if (state.activeTab === 'kline') setTimeout(drawCharts, 60);
    });
    btnDesk.addEventListener('click', () => {
      document.body.classList.remove('mode-mobile');
      document.body.classList.add('mode-desktop');
      btnDesk.classList.add('active');
      btnMob.classList.remove('active');
      btnDesk.setAttribute('aria-pressed', 'true');
      btnMob.setAttribute('aria-pressed', 'false');
      if (state.activeTab === 'kline') setTimeout(drawCharts, 60);
    });

    // Header actions
    document.getElementById('btnQuickSearch').addEventListener('click', openSearchModal);
    document.getElementById('btnHeaderTg').addEventListener('click', () => switchTab('alerts'));
    document.getElementById('btnCloseSearch').addEventListener('click', closeSearchModal);
    document.getElementById('searchModal').addEventListener('click', (e) => {
      if (e.target.id === 'searchModal') closeSearchModal();
    });
    document.getElementById('modalSearchInput').addEventListener('input', (e) => {
      renderSearchModalResults(e.target.value);
    });

    // Session briefing switch
    document.querySelectorAll('[data-session]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.activeSession = btn.dataset.session;
        document.querySelectorAll('[data-session]').forEach((b) => b.classList.toggle('active', b === btn));
        renderBriefing();
      });
    });

    // Sector sort
    document.querySelectorAll('#sectorSortPills .pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.sectorSort = btn.dataset.sort;
        document.querySelectorAll('#sectorSortPills .pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderSectors();
      });
    });

    // Radar filters
    document.querySelectorAll('#radarFilterPills .pill-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.radarStrategy = btn.dataset.strategy;
        document.querySelectorAll('#radarFilterPills .pill-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderRadar();
      });
    });
    document.getElementById('radarSearchInput').addEventListener('input', (e) => {
      state.radarQuery = e.target.value;
      renderRadar();
    });

    // Timeframe switch
    document.querySelectorAll('#timeframeSwitch .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.timeframe = btn.dataset.tf;
        state.hoverIndex = null;
        document.querySelectorAll('#timeframeSwitch .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
        drawCharts();
      });
    });

    // MA toggles
    document.querySelectorAll('#maToggles .ma-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const ma = Number(btn.dataset.ma);
        state.maVisible[ma] = !state.maVisible[ma];
        btn.classList.toggle('active', state.maVisible[ma]);
        drawCharts();
      });
    });

    // Subchart switch
    document.querySelectorAll('#subchartSwitch .sub-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.subchart = btn.dataset.sub;
        document.querySelectorAll('#subchartSwitch .sub-tab').forEach((b) => b.classList.toggle('active', b === btn));
        drawCharts();
      });
    });

    // Custom watchlist add form
    const addForm = document.getElementById('addWatchForm');
    if (addForm) {
      addForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const codeEl = document.getElementById('inputNewCode');
        const bpEl = document.getElementById('inputNewBreakout');
        const dpEl = document.getElementById('inputNewDefense');
        const code = codeEl.value.trim().toUpperCase();
        if (!/^[0-9A-Z]{4,6}$/.test(code)) {
          showToast('請輸入正確的 4～6 碼台股代號（例如 2303、0050）');
          return;
        }
        const bp = Number(bpEl.value) || 0;
        const dp = Number(dpEl.value) || 0;
        const existing = state.watchlist.find((w) => w.code === code);
        const st = findStockExact(code);
        if (existing) {
          if (bp > 0) existing.breakoutPrice = bp;
          if (dp > 0) existing.defensePrice = dp;
        } else {
          state.watchlist.unshift({
            code,
            breakoutPrice: bp,
            defensePrice: dp,
            note: st ? st.name : '網頁新增'
          });
        }
        saveWatchlist();
        const synced = await pushWatchlistToServer({
          action: 'add',
          code,
          breakoutPrice: bp,
          defensePrice: dp,
          note: st ? st.name : '網頁新增'
        });
        codeEl.value = '';
        bpEl.value = '';
        dpEl.value = '';
        renderRadar();
        renderKlineSection();
        renderAlerts();
        if (state.live.workerUrl) pollLiveQuotes(true);
        showToast(synced ? `✅ 已加入 ${code} 並同步至「監控股票清單.txt」` : `✅ 已加入 ${code} 至本機瀏覽器清單`);
      });
    }

    // Live Cloudflare Worker Controls
    const btnOpenLive = document.getElementById('btnOpenLiveConfig');
    if (btnOpenLive) {
      btnOpenLive.addEventListener('click', () => {
        switchTab('alerts');
        setTimeout(() => {
          const card = document.getElementById('liveConfigCard');
          if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 80);
      });
    }
    const btnRefNow = document.getElementById('btnRefreshNow');
    if (btnRefNow) btnRefNow.addEventListener('click', () => pollLiveQuotes(true));

    const btnTogglePause = document.getElementById('btnTogglePause');
    if (btnTogglePause) {
      btnTogglePause.addEventListener('click', () => {
        state.live.paused = !state.live.paused;
        if (state.live.paused) {
          updateLiveStatusUI('paused', `已暫停自動更新（最後 ${state.live.lastFetchedAt || '--:--'}）`);
          showToast('已暫停 15 秒自動更新');
        } else {
          pollLiveQuotes(true);
        }
      });
    }

    const btnSaveWorker = document.getElementById('btnSaveWorker');
    if (btnSaveWorker) {
      btnSaveWorker.addEventListener('click', () => {
        const raw = document.getElementById('inputWorkerUrl').value;
        const clean = normalizeWorkerUrl(raw);
        if (!clean) {
          showToast('請輸入正確的 https://...workers.dev 網址');
          return;
        }
        saveWorkerUrl(clean);
        state.live.paused = false;
        startLivePolling();
        pollLiveQuotes(true);
      });
    }

    const btnClearWorker = document.getElementById('btnClearWorker');
    if (btnClearWorker) {
      btnClearWorker.addEventListener('click', () => {
        saveWorkerUrl('');
        document.getElementById('inputWorkerUrl').value = '';
        if (state.live.timerId) clearInterval(state.live.timerId);
        state.live.timerId = null;
        state.live.connected = false;
        updateLiveStatusUI('idle', '已切回示範模式｜可隨時重新綁定 Cloudflare 即時源');
        showToast('已切回示範模擬模式');
      });
    }

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && state.live.workerUrl && !state.live.paused) {
        pollLiveQuotes(false);
      }
    });

    // Telegram simulate
    document.getElementById('tgStockSelect').addEventListener('change', (e) => {
      renderTelegramPreview(e.target.value);
    });
    document.getElementById('btnSimulateTg').addEventListener('click', () => {
      const code = document.getElementById('tgStockSelect').value;
      renderTelegramPreview(code);
      showToast(`已模擬推送 ${getStock(code).name} (${code}) Telegram 訊號卡！`);
    });

    bindCanvasInteraction();
    window.addEventListener('resize', () => {
      if (state.activeTab === 'kline') drawCharts();
    });
  }

  // Register PWA Service Worker (safe on HTTP/HTTPS)
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  initEvents();
  renderAll();
  startLivePolling();
  tryLoadRealSnapshot();
  syncWatchlistFromServer();
})();
