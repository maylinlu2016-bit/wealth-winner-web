/* 理財大贏家 — 示範模擬資料庫（非即時報價，僅供原型操作與量化研究參考） */

(function () {
  function seededRandom(seed) {
    let s = seed % 2147483647;
    if (s <= 0) s += 2147483646;
    return function () {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
  }

  function generateCandles(seed, basePrice, finalPrice, trendType, avgVol) {
    const rand = seededRandom(seed);
    const totalDays = 45;
    const candles = [];
    let current = basePrice;
    const stepDrift = (finalPrice - basePrice) / totalDays;

    const baseDate = new Date(2026, 10, 1); // 示範日期起點
    let dayOffset = 0;

    for (let i = 0; i < totalDays; i++) {
      let d = new Date(baseDate.getTime() + dayOffset * 86400000);
      while (d.getDay() === 0 || d.getDay() === 6) {
        dayOffset += 1;
        d = new Date(baseDate.getTime() + dayOffset * 86400000);
      }
      dayOffset += 1;

      const progress = i / (totalDays - 1);
      let bias = stepDrift;
      let volMult = 0.75 + rand() * 0.65;
      let signal = null;

      if (trendType === 'breakout' && i >= totalDays - 5) {
        bias = (finalPrice - current) / (totalDays - i);
        volMult = i === totalDays - 1 ? 2.35 : 1.35 + rand() * 0.55;
        if (i === totalDays - 1) signal = 'bull';
        if (i === totalDays - 14) signal = 'bull';
      } else if (trendType === 'trust' && i >= totalDays - 6) {
        bias = (finalPrice - current) / (totalDays - i);
        volMult = 1.2 + rand() * 0.6;
        if (i === totalDays - 3) signal = 'bull';
      } else if (trendType === 'warning') {
        if (i < totalDays - 5) {
          bias = Math.abs(stepDrift) * 1.15;
        } else {
          bias = (finalPrice - current) / (totalDays - i);
          volMult = i === totalDays - 1 ? 2.6 : 1.5 + rand() * 0.6;
          if (i === totalDays - 1) signal = 'warn';
        }
      } else if (i === totalDays - 1) {
        bias = finalPrice - current;
      }

      const noise = (rand() - 0.48) * basePrice * 0.024;
      const open = Number(current.toFixed(2));
      let close = i === totalDays - 1 ? finalPrice : Number(Math.max(10, open + bias + noise).toFixed(2));
      const wickUp = Math.abs(rand() * basePrice * (signal === 'warn' ? 0.036 : 0.015));
      const wickDown = Math.abs(rand() * basePrice * 0.014);
      const high = Number((Math.max(open, close) + wickUp).toFixed(2));
      const low = Number(Math.max(5, Math.min(open, close) - wickDown).toFixed(2));
      const volume = Math.round(avgVol * volMult);

      const bullBias = close >= open ? 1 : -1;
      const foreign = Math.round((rand() * 0.14 - (bullBias > 0 ? 0.04 : 0.09)) * volume);
      const trust = Math.round(
        (trendType === 'trust' && i >= totalDays - 6 ? 0.05 + rand() * 0.07 : (rand() - 0.48) * 0.04) * volume
      );
      const dealer = Math.round((rand() - 0.5) * 0.03 * volume);
      const mainForce = Math.round(foreign * 0.65 + trust * 0.9 + (rand() - (signal === 'warn' ? 0.72 : 0.42)) * volume * 0.12);

      const mm = String(d.getMonth() + 1).padStart(2, '0');
      const dd = String(d.getDate()).padStart(2, '0');

      candles.push({
        date: `${mm}/${dd}`,
        open,
        high,
        low,
        close,
        volume,
        foreign,
        trust,
        dealer,
        mainForce,
        signal
      });
      current = close;
    }
    return candles;
  }

  function generateIntraday(prevClose, close, seed) {
    const rand = seededRandom(seed + 99);
    const pts = [];
    let p = prevClose * (1 + (rand() - 0.45) * 0.01);
    const steps = 45; // 09:00 ~ 13:30 每 6 分鐘
    for (let i = 0; i <= steps; i++) {
      const mins = i * 6;
      const hh = String(9 + Math.floor(mins / 60)).padStart(2, '0');
      const mm = String(mins % 60).padStart(2, '0');
      const target = prevClose + ((close - prevClose) * i) / steps;
      p = i === steps ? close : p + (target - p) * 0.35 + (rand() - 0.5) * prevClose * 0.004;
      pts.push({ time: `${hh}:${mm}`, price: Number(p.toFixed(2)) });
    }
    return pts;
  }

  const STOCKS = [
    {
      code: '2330',
      name: '台積電',
      sectorId: 'cowos',
      sectorName: '先進封裝 CoWoS',
      price: 1085.0,
      prevClose: 1055.0,
      volume: 42680,
      volRatio: 1.92,
      strategies: ['breakout', 'leader'],
      signalType: 'bull',
      signalTitle: '帶量突破前高觀察',
      conditions: ['收盤站上 5MA / 20MA 多頭排列', '成交量為 5 日均量 1.92 倍', '外資與投信同步偏多買超'],
      instStreak: '外資連 4 買',
      health: {
        trend: { score: 91, desc: '均線多頭發散，沿 5 日線墊高' },
        volume: { score: 86, desc: '價漲量增，換手結構健康' },
        inst: { score: 88, desc: '外資與投信雙買超支撐' },
        chip: { score: 84, desc: '千張大戶比例小幅回升' }
      },
      healthSummary: '權值領頭羊帶動先進封裝族群資金升溫，量價與外資動向同步偏多；留意短線乖離率擴大時之震盪風險。',
      brokersBuy: [
        { name: '摩根大通', net: '+4,820', dayTrade: false },
        { name: '高盛證券', net: '+3,410', dayTrade: false },
        { name: '美林證券', net: '+2,190', dayTrade: false },
        { name: '凱基台北', net: '+1,640', dayTrade: true },
        { name: '元大台北', net: '+1,120', dayTrade: false }
      ],
      brokersSell: [
        { name: '瑞士信貸', net: '-1,980', dayTrade: false },
        { name: '富邦證券', net: '-1,420', dayTrade: false },
        { name: '群益金鼎', net: '-1,050', dayTrade: false },
        { name: '永豐金信義', net: '-890', dayTrade: true },
        { name: '國泰綜合', net: '-760', dayTrade: false }
      ],
      candles: generateCandles(2330, 995, 1085, 'breakout', 22500),
      intraday: generateIntraday(1055, 1085, 2330)
    },
    {
      code: '3131',
      name: '弘塑',
      sectorId: 'cowos',
      sectorName: '先進封裝 CoWoS',
      price: 1645.0,
      prevClose: 1560.0,
      volume: 2840,
      volRatio: 2.38,
      strategies: ['breakout', 'trust', 'leader'],
      signalType: 'bull',
      signalTitle: '爆量長紅起漲突破',
      conditions: ['單日漲幅 +5.45% 突破箱型上緣', '成交量達 5 日均量 2.38 倍', '投信連續 5 日淨買超鎖碼'],
      instStreak: '投信連 5 買',
      health: {
        trend: { score: 94, desc: '長紅表態突破近 3 週整理區間' },
        volume: { score: 92, desc: '攻擊量能明確放大' },
        inst: { score: 90, desc: '投信買超佔成交比重高' },
        chip: { score: 87, desc: '主力近 5 日集中度明顯提高' }
      },
      healthSummary: '設備族群資金聚焦核心，具備「箱型突破＋投信連買」雙重條件；高價股波動幅度大，宜留意防守均線位置。',
      brokersBuy: [
        { name: '元大證券', net: '+312', dayTrade: false },
        { name: '凱基信義', net: '+248', dayTrade: false },
        { name: '摩根士丹利', net: '+186', dayTrade: false },
        { name: '富邦建國', net: '+145', dayTrade: true },
        { name: '群益敦南', net: '+98', dayTrade: false }
      ],
      brokersSell: [
        { name: '國票安和', net: '-164', dayTrade: true },
        { name: '統一台北', net: '-122', dayTrade: false },
        { name: '永豐金', net: '-95', dayTrade: false },
        { name: '玉山證券', net: '-76', dayTrade: false },
        { name: '華南永昌', net: '-58', dayTrade: false }
      ],
      candles: generateCandles(3131, 1460, 1645, 'breakout', 1200),
      intraday: generateIntraday(1560, 1645, 3131)
    },
    {
      code: '3017',
      name: '奇鋐',
      sectorId: 'aiserver',
      sectorName: 'AI 伺服器散熱',
      price: 688.0,
      prevClose: 654.0,
      volume: 16420,
      volRatio: 2.18,
      strategies: ['breakout', 'trust', 'leader'],
      signalType: 'bull',
      signalTitle: '量增突破月線起漲',
      conditions: ['帶量站回 20MA 並突破下降切線', '量比 2.18 倍、尾盤收近最高點', '投信連 4 買＋外資由賣轉買'],
      instStreak: '投信連 4 買',
      health: {
        trend: { score: 89, desc: '站上所有短中期均線' },
        volume: { score: 90, desc: '突破量能達月均量兩倍以上' },
        inst: { score: 87, desc: '內外資同步轉向偏多' },
        chip: { score: 85, desc: '主力買盤集中度提升至 +14.2%' }
      },
      healthSummary: 'AI 伺服器散熱指標率先轉強，投信連續卡位且量能有效放大，屬於標準「族群領漲＋法人同買」觀察範例。',
      brokersBuy: [
        { name: '凱基台北', net: '+1,820', dayTrade: true },
        { name: '摩根士丹利', net: '+1,340', dayTrade: false },
        { name: '元大台北', net: '+980', dayTrade: false },
        { name: '瑞銀證券', net: '+745', dayTrade: false },
        { name: '富邦證券', net: '+620', dayTrade: false }
      ],
      brokersSell: [
        { name: '美商高盛', net: '-890', dayTrade: false },
        { name: '群益台北', net: '-640', dayTrade: true },
        { name: '國泰敦南', net: '-520', dayTrade: false },
        { name: '兆豐台北', net: '-410', dayTrade: false },
        { name: '合庫證券', net: '-325', dayTrade: false }
      ],
      candles: generateCandles(3017, 610, 688, 'breakout', 7500),
      intraday: generateIntraday(654, 688, 3017)
    },
    {
      code: '2382',
      name: '廣達',
      sectorId: 'aiserver',
      sectorName: 'AI 伺服器散熱',
      price: 304.5,
      prevClose: 296.0,
      volume: 38900,
      volRatio: 1.54,
      strategies: ['trust'],
      signalType: 'bull',
      signalTitle: '投信溫和連買墊高',
      conditions: ['投信連續 6 日買超不間斷', '沿 10MA 穩步推升、量價配合溫和', 'AI 伺服器族群資金佔比居冠'],
      instStreak: '投信連 6 買',
      health: {
        trend: { score: 82, desc: '緩步墊高格局，波段支撐穩固' },
        volume: { score: 76, desc: '溫和放量，未見失控爆量' },
        inst: { score: 89, desc: '投信連續買超格局明確' },
        chip: { score: 80, desc: '融資穩定、籌碼相對沉澱' }
      },
      healthSummary: '大型 AI 代工權值呈波段溫和走強，投信籌碼延續性佳，屬於穩健型法人鎖碼觀察樣本。',
      brokersBuy: [
        { name: '元大證券', net: '+2,640', dayTrade: false },
        { name: '摩根大通', net: '+1,950', dayTrade: false },
        { name: '新加坡商瑞銀', net: '+1,420', dayTrade: false },
        { name: '永豐金台北', net: '+880', dayTrade: false },
        { name: '富邦新店', net: '+610', dayTrade: false }
      ],
      brokersSell: [
        { name: '花旗環球', net: '-1,540', dayTrade: false },
        { name: '凱基松山', net: '-980', dayTrade: true },
        { name: '國泰綜合', net: '-790', dayTrade: false },
        { name: '統一證券', net: '-620', dayTrade: false },
        { name: '群益金鼎', net: '-510', dayTrade: false }
      ],
      candles: generateCandles(2382, 276, 304.5, 'trust', 25200),
      intraday: generateIntraday(296, 304.5, 2382)
    },
    {
      code: '2317',
      name: '鴻海',
      sectorId: 'aiserver',
      sectorName: 'AI 伺服器散熱',
      price: 214.0,
      prevClose: 209.5,
      volume: 64200,
      volRatio: 1.48,
      strategies: ['trust'],
      signalType: 'bull',
      signalTitle: '外資回補＋月線翻揚',
      conditions: ['收盤重新站穩 20MA 之上', '三大法人合計淨買超逾 1.2 萬張', '成交量溫和放大至 1.48 倍'],
      instStreak: '三大法人連 3 買',
      health: {
        trend: { score: 78, desc: '整理尾聲重回月線上緣' },
        volume: { score: 74, desc: '量能回溫待補量表態' },
        inst: { score: 83, desc: '外資賣壓趨緩轉回補' },
        chip: { score: 77, desc: '大戶持股結構漸穩' }
      },
      healthSummary: '大型權值整理後逐步回神，三大法人態度轉趨正向，後續觀察成交量能否持續放大挑戰前高。',
      brokersBuy: [
        { name: '美林證券', net: '+5,120', dayTrade: false },
        { name: '摩根大通', net: '+3,880', dayTrade: false },
        { name: '元大台北', net: '+2,450', dayTrade: false },
        { name: '國泰綜合', net: '+1,920', dayTrade: false },
        { name: '富邦台北', net: '+1,340', dayTrade: false }
      ],
      brokersSell: [
        { name: '瑞士銀行', net: '-2,760', dayTrade: false },
        { name: '野村證券', net: '-1,890', dayTrade: false },
        { name: '凱基台北', net: '-1,540', dayTrade: true },
        { name: '群益金鼎', net: '-1,120', dayTrade: false },
        { name: '永豐金', net: '-860', dayTrade: false }
      ],
      candles: generateCandles(2317, 198, 214, 'trust', 43500),
      intraday: generateIntraday(209.5, 214, 2317)
    },
    {
      code: '3363',
      name: '上詮',
      sectorId: 'cpo',
      sectorName: '矽光子 CPO',
      price: 268.5,
      prevClose: 251.0,
      volume: 29450,
      volRatio: 2.74,
      strategies: ['breakout', 'leader'],
      signalType: 'bull',
      signalTitle: '族群領漲爆量強攻',
      conditions: ['單日漲幅 +6.97%，領漲矽光子族群', '量比 2.74 倍創近一個月最大量', '開盤 30 分鐘即帶量突破整理高點'],
      instStreak: '外資連 3 買',
      health: {
        trend: { score: 93, desc: '強勢突破型態，短線動能最強' },
        volume: { score: 95, desc: '滾量攻擊，資金集中度極高' },
        inst: { score: 80, desc: '外資短線積極切入' },
        chip: { score: 74, desc: '隔日沖分點同步參與，需留意次日震盪' }
      },
      healthSummary: '矽光子族群人氣領頭羊，量能與型態皆為強攻特徵；但模擬分點顯示短線隔日沖活絡，次日早盤需留意洗盤。',
      brokersBuy: [
        { name: '凱基台北', net: '+2,410', dayTrade: true },
        { name: '富邦建國', net: '+1,680', dayTrade: true },
        { name: '摩根士丹利', net: '+1,240', dayTrade: false },
        { name: '元大市政', net: '+920', dayTrade: false },
        { name: '國票敦北', net: '+680', dayTrade: true }
      ],
      brokersSell: [
        { name: '永豐金板橋', net: '-1,120', dayTrade: false },
        { name: '統一台中', net: '-890', dayTrade: false },
        { name: '群益中壢', net: '-740', dayTrade: false },
        { name: '玉山桃園', net: '-610', dayTrade: false },
        { name: '康和證券', net: '-490', dayTrade: false }
      ],
      candles: generateCandles(3363, 215, 268.5, 'breakout', 10700),
      intraday: generateIntraday(251, 268.5, 3363)
    },
    {
      code: '2383',
      name: '台光電',
      sectorId: 'cpo',
      sectorName: '矽光子 CPO',
      price: 572.0,
      prevClose: 551.0,
      volume: 8640,
      volRatio: 1.86,
      strategies: ['trust', 'leader'],
      signalType: 'bull',
      signalTitle: '投信連 7 買＋創波段高',
      conditions: ['投信連買 7 日，籌碼鎖定度高', '量比 1.86 倍穩步越過前高壓力', '高階 CCL 與光通訊題材雙動能'],
      instStreak: '投信連 7 買',
      health: {
        trend: { score: 88, desc: '階梯式上漲，均線排列完整' },
        volume: { score: 83, desc: '攻堅補量且未過熱' },
        inst: { score: 94, desc: '投信重倉連續加碼' },
        chip: { score: 90, desc: '籌碼高度集中，散戶比重下降' }
      },
      healthSummary: '基本面與投信籌碼兼具的波段指標股，屬於典型「法人推升、籌碼沉澱」型態。',
      brokersBuy: [
        { name: '元大證券', net: '+960', dayTrade: false },
        { name: '凱基證券', net: '+740', dayTrade: false },
        { name: '富邦證券', net: '+580', dayTrade: false },
        { name: '摩根大通', net: '+460', dayTrade: false },
        { name: '群益敦南', net: '+390', dayTrade: false }
      ],
      brokersSell: [
        { name: '美林證券', net: '-510', dayTrade: false },
        { name: '國泰綜合', net: '-420', dayTrade: false },
        { name: '永豐金信義', net: '-340', dayTrade: true },
        { name: '兆豐證券', net: '-290', dayTrade: false },
        { name: '台新證券', net: '-210', dayTrade: false }
      ],
      candles: generateCandles(2383, 498, 572, 'trust', 4650),
      intraday: generateIntraday(551, 572, 2383)
    },
    {
      code: '1519',
      name: '華城',
      sectorId: 'power',
      sectorName: '重電儲能',
      price: 618.0,
      prevClose: 642.0,
      volume: 14850,
      volRatio: 2.52,
      strategies: ['warning'],
      signalType: 'warn',
      signalTitle: '高檔爆量留上影線警戒',
      conditions: ['開高走低收長黑 K 並跌破 5 日均線', '單日成交量暴增至 5 日均量 2.52 倍', '三大法人同步由買轉賣超'],
      instStreak: '外資投信轉賣',
      health: {
        trend: { score: 42, desc: '短線跌破 5MA，留意回測月線支撐' },
        volume: { score: 38, desc: '高檔爆量收黑，獲利了結賣壓重' },
        inst: { score: 35, desc: '法人同步調節減碼' },
        chip: { score: 41, desc: '主力連 2 日轉賣，籌碼趨於發散' }
      },
      healthSummary: '符合「高檔爆量轉弱警戒條件」，短線追高賣壓湧現；適合做為風險控管與移動停利觀察案例。',
      brokersBuy: [
        { name: '國泰綜合', net: '+680', dayTrade: false },
        { name: '元大板橋', net: '+520', dayTrade: false },
        { name: '富邦台中', net: '+440', dayTrade: false },
        { name: '永豐金新竹', net: '+370', dayTrade: false },
        { name: '玉山證券', net: '+310', dayTrade: false }
      ],
      brokersSell: [
        { name: '凱基台北', net: '-1,890', dayTrade: true },
        { name: '摩根士丹利', net: '-1,420', dayTrade: false },
        { name: '美商高盛', net: '-1,150', dayTrade: false },
        { name: '元大台北', net: '-840', dayTrade: false },
        { name: '群益台北', net: '-690', dayTrade: true }
      ],
      candles: generateCandles(1519, 595, 618, 'warning', 5900),
      intraday: generateIntraday(642, 618, 1519)
    },
    {
      code: '2603',
      name: '長榮',
      sectorId: 'shipping',
      sectorName: '航運貨櫃',
      price: 218.5,
      prevClose: 224.0,
      volume: 31200,
      volRatio: 2.04,
      strategies: ['warning'],
      signalType: 'warn',
      signalTitle: '跌破月線＋資金流出警戒',
      conditions: ['收盤失守 20 日均線支撐', '航運族群成交比重較昨日縮減 1.8%', '外資連續 3 日淨賣超'],
      instStreak: '外資連 3 賣',
      health: {
        trend: { score: 46, desc: '跌落短期均線下方整理' },
        volume: { score: 49, desc: '下殺出量，反彈阻力增加' },
        inst: { score: 40, desc: '外資連日調節為主' },
        chip: { score: 48, desc: '融資逆勢增加，籌碼偏凌亂' }
      },
      healthSummary: '資金自傳產航運輪出轉往電子主流，技術面與法人籌碼同步轉弱，列為減碼風險觀察。',
      brokersBuy: [
        { name: '元大台中', net: '+1,120', dayTrade: false },
        { name: '富邦台南', net: '+860', dayTrade: false },
        { name: '國泰高雄', net: '+740', dayTrade: false },
        { name: '凱基桃園', net: '+620', dayTrade: false },
        { name: '永豐金', net: '+510', dayTrade: false }
      ],
      brokersSell: [
        { name: '瑞銀證券', net: '-2,410', dayTrade: false },
        { name: '摩根大通', net: '-1,980', dayTrade: false },
        { name: '花旗環球', net: '-1,460', dayTrade: false },
        { name: '美林證券', net: '-1,120', dayTrade: false },
        { name: '凱基台北', net: '-780', dayTrade: true }
      ],
      candles: generateCandles(2603, 228, 218.5, 'warning', 15300),
      intraday: generateIntraday(224, 218.5, 2603)
    },
    {
      code: '2454',
      name: '聯發科',
      sectorId: 'cowos',
      sectorName: '先進封裝 CoWoS',
      price: 1385.0,
      prevClose: 1350.0,
      volume: 9420,
      volRatio: 1.72,
      strategies: ['trust'],
      signalType: 'bull',
      signalTitle: '法人回補站上季線',
      conditions: ['站上 MA20 與 MA60 黃金交叉', '投信與外資同步連 3 日買超', '高階 AI 手機晶片題材發酵'],
      instStreak: '投信連 3 買',
      health: {
        trend: { score: 85, desc: '中期均線轉強，結構轉佳' },
        volume: { score: 80, desc: '量能溫和遞增' },
        inst: { score: 86, desc: '法人買盤整齊' },
        chip: { score: 84, desc: '大戶籌碼集中度上升' }
      },
      healthSummary: 'IC 設計龍頭重返多頭排列，法人同步回補，屬於權值穩健型轉強訊號。',
      brokersBuy: [
        { name: '摩根大通', net: '+1,180', dayTrade: false },
        { name: '高盛證券', net: '+890', dayTrade: false },
        { name: '元大證券', net: '+640', dayTrade: false },
        { name: '富邦證券', net: '+420', dayTrade: false },
        { name: '凱基信義', net: '+350', dayTrade: false }
      ],
      brokersSell: [
        { name: '瑞士信貸', net: '-620', dayTrade: false },
        { name: '野村證券', net: '-490', dayTrade: false },
        { name: '永豐金', net: '-380', dayTrade: false },
        { name: '國泰綜合', net: '-290', dayTrade: false },
        { name: '群益金鼎', net: '-240', dayTrade: false }
      ],
      candles: generateCandles(2454, 1280, 1385, 'trust', 5500),
      intraday: generateIntraday(1350, 1385, 2454)
    },
    {
      code: '2881',
      name: '富邦金',
      sectorId: 'finance',
      sectorName: '金融權值',
      price: 92.8,
      prevClose: 91.9,
      volume: 24600,
      volRatio: 1.15,
      strategies: [],
      signalType: 'bull',
      signalTitle: '穩健控盤緩步墊高',
      conditions: ['股價穩居月線之上', '波動度低，具大盤穩盤角色'],
      instStreak: '外資小幅買超',
      health: {
        trend: { score: 74, desc: '平穩偏多整理' },
        volume: { score: 65, desc: '量能平穩無異常' },
        inst: { score: 75, desc: '長線外資溫和配置' },
        chip: { score: 79, desc: '大戶持股穩定度高' }
      },
      healthSummary: '金融權值維持穩盤角色，量價溫和無明顯起漲爆量，適合做為防禦型觀察。',
      brokersBuy: [
        { name: '美林證券', net: '+1,450', dayTrade: false },
        { name: '富邦台北', net: '+1,120', dayTrade: false },
        { name: '元大證券', net: '+860', dayTrade: false },
        { name: '國泰綜合', net: '+690', dayTrade: false },
        { name: '兆豐證券', net: '+520', dayTrade: false }
      ],
      brokersSell: [
        { name: '瑞銀證券', net: '-920', dayTrade: false },
        { name: '花旗環球', net: '-780', dayTrade: false },
        { name: '凱基證券', net: '-610', dayTrade: false },
        { name: '群益金鼎', net: '-490', dayTrade: false },
        { name: '永豐金', net: '-410', dayTrade: false }
      ],
      candles: generateCandles(2881, 88.5, 92.8, 'trust', 21400),
      intraday: generateIntraday(91.9, 92.8, 2881)
    },
    {
      code: '1795',
      name: '美時',
      sectorId: 'biotech',
      sectorName: '生技醫療',
      price: 291.5,
      prevClose: 279.5,
      volume: 7920,
      volRatio: 2.24,
      strategies: ['breakout'],
      signalType: 'bull',
      signalTitle: '低檔帶量 V 轉突破',
      conditions: ['回測季線後帶量長紅收復 5MA/20MA', '量比 2.24 倍出現底部攻擊訊號', '資金輪動防禦型生技補漲'],
      instStreak: '投信首日轉買',
      health: {
        trend: { score: 81, desc: '底部轉強站回短中期均線' },
        volume: { score: 87, desc: '底部第一根攻擊量明確' },
        inst: { score: 78, desc: '投信由賣轉買首日表態' },
        chip: { score: 76, desc: '籌碼止穩轉集中' }
      },
      healthSummary: '生技族群非電子輪動亮點，出現「低檔帶量轉折」條件，可追蹤次日量能是否延續。',
      brokersBuy: [
        { name: '元大台北', net: '+680', dayTrade: false },
        { name: '摩根士丹利', net: '+540', dayTrade: false },
        { name: '凱基信義', net: '+410', dayTrade: true },
        { name: '富邦證券', net: '+330', dayTrade: false },
        { name: '國泰敦南', net: '+260', dayTrade: false }
      ],
      brokersSell: [
        { name: '瑞士銀行', net: '-390', dayTrade: false },
        { name: '統一證券', net: '-310', dayTrade: false },
        { name: '永豐金', net: '-260', dayTrade: false },
        { name: '群益金鼎', net: '-210', dayTrade: false },
        { name: '華南永昌', net: '-170', dayTrade: false }
      ],
      candles: generateCandles(1795, 265, 291.5, 'breakout', 3550),
      intraday: generateIntraday(279.5, 291.5, 1795)
    }
  ];

  const SECTORS = [
    {
      id: 'cpo',
      name: '矽光子 CPO',
      changePct: 4.32,
      flowShare: 11.4,
      shareDelta: 2.8,
      netFlowBillion: 68.5,
      instTag: '外資主力齊衝',
      leaderCodes: ['3363', '2383', '2330']
    },
    {
      id: 'cowos',
      name: '先進封裝 CoWoS',
      changePct: 3.18,
      flowShare: 21.6,
      shareDelta: 3.1,
      netFlowBillion: 94.2,
      instTag: '內外資同步加碼',
      leaderCodes: ['3131', '2330', '2454']
    },
    {
      id: 'aiserver',
      name: 'AI 伺服器散熱',
      changePct: 2.76,
      flowShare: 24.8,
      shareDelta: 1.9,
      netFlowBillion: 82.4,
      instTag: '投信連買鎖碼',
      leaderCodes: ['3017', '2382', '2317']
    },
    {
      id: 'biotech',
      name: '生技醫療',
      changePct: 1.85,
      flowShare: 5.2,
      shareDelta: 0.9,
      netFlowBillion: 14.6,
      instTag: '投信試單轉買',
      leaderCodes: ['1795', '2383', '2454']
    },
    {
      id: 'satcom',
      name: '網通低軌衛星',
      changePct: 1.24,
      flowShare: 6.1,
      shareDelta: 0.4,
      netFlowBillion: 9.8,
      instTag: '溫和輪動整理',
      leaderCodes: ['2454', '3363', '2317']
    },
    {
      id: 'finance',
      name: '金融權值',
      changePct: 0.62,
      flowShare: 8.7,
      shareDelta: -0.3,
      netFlowBillion: 5.2,
      instTag: '穩盤防禦配置',
      leaderCodes: ['2881', '2330', '2317']
    },
    {
      id: 'shipping',
      name: '航運貨櫃',
      changePct: -1.94,
      flowShare: 7.4,
      shareDelta: -1.8,
      netFlowBillion: -31.5,
      instTag: '外資連 3 日調節',
      leaderCodes: ['2603', '2881', '1519']
    },
    {
      id: 'power',
      name: '重電儲能',
      changePct: -2.68,
      flowShare: 6.8,
      shareDelta: -2.1,
      netFlowBillion: -42.0,
      instTag: '高檔爆量獲利了結',
      leaderCodes: ['1519', '2603', '2881']
    }
  ];

  const MARKET_DEMO = {
    sourceLabel: '示範模擬數據（非即時報價）',
    updatedAt: '示範基準日 13:30 收盤模擬',
    indices: [
      { name: '加權指數 TAIEX', value: 23486.42, change: 268.15, pct: 1.15, volume: '4,382 億' },
      { name: '櫃買指數 OTC', value: 268.74, change: 3.92, pct: 1.48, volume: '1,164 億' }
    ],
    breadth: { up: 618, flat: 112, down: 294 },
    institutional: [
      { name: '外資', value: 184.6 },
      { name: '投信', value: 62.8 },
      { name: '自營商', value: -19.4 }
    ],
    instInsight: '外資回補權值＋投信連續鎖碼中小型電子，電子資金成交比重回升至 71.2%，傳產重電與航運短線出現獲利調節。',
    briefings: {
      pre: {
        tags: ['08:30 盤前觀察', 'AI／半導體美股領漲', '留意投信連買股'],
        bullets: [
          '昨日資金明顯回流「先進封裝 CoWoS」與「AI 伺服器散熱」，成交比重合計逾 46%。',
          '觀察焦點：3131 弘塑、3017 奇鋐連續獲投信加碼，留意早盤開高後量能是否延續。',
          '風險提示：1519 華城與航運族群近期高檔震盪加大，留意 5 日均線防守位置。'
        ]
      },
      intra: {
        tags: ['11:15 盤中脈動', '矽光子帶量衝鋒', '資金集中電子主流'],
        bullets: [
          '預估大盤量能放大至 4,300 億以上，呈現價漲量增偏多格局；櫃買中小型股漲勢更勝大盤。',
          '起漲雷達即時掃描：3363 上詮、3131 弘塑量比突破 2.3 倍，帶動同族群次要個股齊步轉強。',
          '警戒雷達：1519 華城開高翻黑爆量跌破短均線，已觸發「高檔爆量警戒」條件（可推送 Telegram）。'
        ]
      },
      post: {
        tags: ['15:30 盤後籌碼總結', '三大法人合計 +228.0 億', '可由 TWSE 腳本自動更新'],
        bullets: [
          '三大法人合計買超 228.0 億元（外資 +184.6 億、投信 +62.8 億、自營商 -19.4 億）。',
          '今日符合起漲條件共 6 檔、高檔轉弱警戒 2 檔，已整理進「起漲雷達」與「自選推播」頁籤。',
          '執行本機 monitor/twse_telegram_monitor.ps1 可抓取當日真實證交所收盤資料並直送手機 Telegram。'
        ]
      }
    }
  };

  window.WEALTH_DATA = {
    market: MARKET_DEMO,
    sectors: SECTORS,
    stocks: STOCKS
  };
})();
