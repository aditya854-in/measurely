import JSZip from 'jszip';
import type { MeasurementProfile, PlatformId, SpecDecisionState } from '../types/sizing';

const PLATFORM_HOST_MATCHES: Record<PlatformId, string[]> = {
  amazon: ['*://*.amazon.com/*', '*://*.amazon.in/*', '*://*.amazon.co.uk/*'],
  myntra: ['*://*.myntra.com/*'],
  flipkart: ['*://*.flipkart.com/*'],
  zara: ['*://*.zara.com/*'],
  nike: ['*://*.nike.com/*'],
};

export interface GeneratedExtensionFile {
  path: string;
  language: 'json' | 'javascript' | 'html' | 'css' | 'markdown';
  summary: string;
  content: string;
}

export function buildExtensionFiles(
  spec: SpecDecisionState,
  initialProfile?: MeasurementProfile
): GeneratedExtensionFile[] {
  const seed = initialProfile ?? {
    id: 'self',
    name: 'Me',
    relation: 'Self',
    chestCm: 99,
    waistCm: 88,
    hipCm: 100,
    shoulderCm: 45.5,
    inseamCm: 80,
    footLengthCm: 27.1,
    footWidth: 'standard',
    fitPreference: 'regular',
    betweenSizeStrategy: 'size_up_comfort',
    preferredRegion: 'US',
  };

  const matches = spec.universalFallback
    ? ['<all_urls>']
    : spec.platforms.flatMap((p) => PLATFORM_HOST_MATCHES[p]);

  const manifestObj: Record<string, unknown> = {
    manifest_version: 3,
    name: 'Measurely - Live Size Finder',
    version: '1.3.0',
    description:
      'Real-time clothing and shoe size recommendations inside the popup and directly on shopping sites.',
    permissions: ['storage', 'activeTab', 'scripting'],
    host_permissions: Array.from(new Set(matches.length ? matches : ['<all_urls>'])),
    action: {
      default_popup: 'popup.html',
      default_title: 'Measurely Size Finder',
    },
    content_scripts: [
      {
        matches: matches.length ? matches : ['<all_urls>'],
        js: ['matcher.js', 'content.js'],
        run_at: 'document_idle',
      },
    ],
  };

  if (spec.browserTarget === 'firefox_mv3') {
    manifestObj.browser_specific_settings = {
      gecko: { id: 'measurely@extension.local', strict_min_version: '121.0' },
    };
  }

  const matcherJs = `// Measurely Real-Time Size Matcher (shared by popup.html and content.js)
(function (global) {
  const WEIGHTS = {
    't-shirt': { chest: 0.48, shoulder: 0.30, waist: 0.22 },
    jeans: { waist: 0.46, hip: 0.34, inseam: 0.20 },
    running_shoes: { footLength: 1.0 },
    formal_shoes: { footLength: 1.0 },
  };

  function detectCategory(text) {
    const h = (text || '').toLowerCase();
    if (/oxford|derby|loafer|brogue|formal shoe|dress shoe|heel|moccasin/.test(h)) return 'formal_shoes';
    if (/shoe|sneaker|runner|running|trainer|footwear|boot|sandal|slipper|clog|jordan|nike air|pegasus/.test(h)) return 'running_shoes';
    if (/jean|denim|trouser|chino|pant|jogger|short|cargo|legging|skirt/.test(h)) return 'jeans';
    return 't-shirt';
  }

  function parseRange(raw, isInches, isShoe) {
    const clean = String(raw || '').replace(/cm|in|inches|"|'/gi, '').trim();
    const pair = clean.match(/(\\d+(?:\\.\\d+)?)\\s*(?:-|–|—|to)\\s*(\\d+(?:\\.\\d+)?)/i);
    if (pair) {
      let lo = parseFloat(pair[1]);
      let hi = parseFloat(pair[2]);
      if (isInches) { lo *= 2.54; hi *= 2.54; }
      return { min: Math.min(lo, hi), max: Math.max(lo, hi) };
    }
    const single = clean.match(/(\\d+(?:\\.\\d+)?)/);
    if (single) {
      let v = parseFloat(single[1]);
      if (isInches) v *= 2.54;
      const pad = isShoe ? 0.25 : 1.5;
      return { min: v - pad, max: v + pad };
    }
    return null;
  }

  function parseHtmlTable(tableEl) {
    const trs = Array.from(tableEl.querySelectorAll('tr'));
    const matrix = trs
      .map((tr) =>
        Array.from(tr.querySelectorAll('th, td')).map((c) =>
          (c.innerText || c.textContent || '').replace(/\\s+/g, ' ').trim()
        )
      )
      .filter((r) => r.length >= 2);
    if (matrix.length < 2) return null;

    const headers = matrix[0].map((h) => h.toLowerCase());
    const joined = headers.join(' ');
    const isInches = /\\b(in|inch|inches)\\b|"/.test(joined) && !/\\bcm\\b/.test(joined);

    const sizeIdx = headers.findIndex((h) => /size|label|brand size|\\bus\\b|\\buk\\b|\\beu\\b|\\bind\\b/.test(h));
    const idx = {
      size: sizeIdx === -1 ? 0 : sizeIdx,
      chest: headers.findIndex((h) => /chest|bust/.test(h)),
      waist: headers.findIndex((h) => /waist/.test(h)),
      hip: headers.findIndex((h) => /hip|seat/.test(h)),
      shoulder: headers.findIndex((h) => /shoulder|across/.test(h)),
      inseam: headers.findIndex((h) => /inseam|inside leg/.test(h)),
      footLength: headers.findIndex((h) => /foot|heel|mondo|\\bjp\\b|\\bcm\\b|length/.test(h)),
    };

    const isShoe = idx.footLength !== -1 && idx.chest === -1 && idx.waist === -1;
    const rows = matrix
      .slice(1)
      .map((cols) => {
        const row = { label: cols[idx.size] || cols[0] };
        if (idx.chest !== -1 && cols[idx.chest]) row.chest = parseRange(cols[idx.chest], isInches, false);
        if (idx.waist !== -1 && cols[idx.waist]) row.waist = parseRange(cols[idx.waist], isInches, false);
        if (idx.hip !== -1 && cols[idx.hip]) row.hip = parseRange(cols[idx.hip], isInches, false);
        if (idx.shoulder !== -1 && cols[idx.shoulder]) row.shoulder = parseRange(cols[idx.shoulder], isInches, false);
        if (idx.inseam !== -1 && cols[idx.inseam]) row.inseam = parseRange(cols[idx.inseam], isInches, false);
        if (isShoe && idx.footLength !== -1 && cols[idx.footLength]) {
          row.footLength = parseRange(cols[idx.footLength], isInches, true);
        }
        return row;
      })
      .filter((r) => r.label && (r.chest || r.waist || r.hip || r.shoulder || r.inseam || r.footLength));

    if (!rows.length) return null;
    return { rows, isShoe };
  }

  function getAllPersonalSizes(profile) {
    // Tops
    const fitShift =
      profile.fitPreference === 'oversized' ? 3.5 : profile.fitPreference === 'slim' ? -1.5 : 0;
    const c = Number(profile.chestCm || 99) + fitShift;
    const w = Number(profile.waistCm || 88) + fitShift;
    const topFromChest = c < 90 ? 0 : c < 96 ? 1 : c < 102 ? 2 : c < 109 ? 3 : c < 117 ? 4 : 5;
    const topFromWaist = w < 75 ? 0 : w < 81 ? 1 : w < 87 ? 2 : w < 94 ? 3 : w < 102 ? 4 : 5;
    const topIdx = Math.max(topFromChest, topFromWaist); // size up if split
    const topTable = [
      { label: 'XS', us: 'XS', uk: '34', eu: '44', inSize: '36' },
      { label: 'S', us: 'S', uk: '36', eu: '46', inSize: '38' },
      { label: 'M', us: 'M', uk: '38', eu: '48', inSize: '40' },
      { label: 'L', us: 'L', uk: '42', eu: '52', inSize: '42' },
      { label: 'XL', us: 'XL', uk: '44', eu: '54', inSize: '44' },
      { label: 'XXL', us: 'XXL', uk: '46', eu: '56', inSize: '46' },
    ];
    const top = topTable[topIdx];
    const topSplit =
      topFromChest !== topFromWaist
        ? 'Chest fits ' + topTable[topFromChest].label + ', waist fits ' + topTable[topFromWaist].label + ' - sized up for comfort.'
        : 'Matches ' + profile.fitPreference + ' fit preference.';

    // Jeans / Bottoms
    const waistIn = Math.max(24, Math.min(46, Math.round(Number(profile.waistCm || 88) / 2.54)));
    const evenWaist = waistIn % 2 === 1 ? waistIn + 1 : waistIn;
    const jeans = {
      label: String(evenWaist),
      us: 'W' + evenWaist,
      uk: String(evenWaist),
      eu: String(evenWaist + 16),
      inSize: String(evenWaist),
      note: 'Based on ' + Number(profile.waistCm || 88).toFixed(1) + ' cm waist.',
    };

    // Shoes
    const widthPad = profile.footWidth === 'wide' ? 0.4 : profile.footWidth === 'narrow' ? -0.15 : 0;
    const fl = Number(profile.footLengthCm || 27.1) + widthPad;
    const shoeTable = [
      { max: 23.5, us: '5.5', uk: '4.5', eu: '38', inSize: '4.5' },
      { max: 24.0, us: '6', uk: '5', eu: '38.5', inSize: '5' },
      { max: 24.5, us: '6.5', uk: '5.5', eu: '39', inSize: '5.5' },
      { max: 25.0, us: '7', uk: '6', eu: '40', inSize: '6' },
      { max: 25.5, us: '7.5', uk: '6.5', eu: '40.5', inSize: '6.5' },
      { max: 26.0, us: '8', uk: '7', eu: '41', inSize: '7' },
      { max: 26.5, us: '8.5', uk: '7.5', eu: '42', inSize: '7.5' },
      { max: 27.0, us: '9', uk: '8', eu: '42.5', inSize: '8' },
      { max: 27.5, us: '9.5', uk: '8.5', eu: '43', inSize: '8.5' },
      { max: 28.0, us: '10', uk: '9', eu: '44', inSize: '9' },
      { max: 28.5, us: '10.5', uk: '9.5', eu: '44.5', inSize: '9.5' },
      { max: 29.0, us: '11', uk: '10', eu: '45', inSize: '10' },
      { max: 30.0, us: '12', uk: '11', eu: '46', inSize: '11' },
      { max: 99, us: '13', uk: '12', eu: '47.5', inSize: '12' },
    ];
    const shoe = shoeTable.find((s) => fl <= s.max) || shoeTable[shoeTable.length - 1];
    const shoeNote =
      profile.footWidth === 'wide'
        ? 'Added +0.5 size buffer for wide feet.'
        : profile.footWidth === 'narrow'
          ? 'Standard last for narrow feet.'
          : 'Standard D width.';

    return {
      top: { ...top, note: topSplit, regionsText: 'US ' + top.us + ' / UK ' + top.uk + ' / EU ' + top.eu + ' / IN ' + top.inSize },
      jeans: { ...jeans, regionsText: 'US ' + jeans.us + ' / UK ' + jeans.uk + ' / EU ' + jeans.eu + ' / IN ' + jeans.inSize },
      shoes: {
        ...shoe,
        label: 'UK ' + shoe.uk,
        altLabels: [shoe.us, shoe.uk, shoe.eu, 'US ' + shoe.us, 'UK ' + shoe.uk, 'EU ' + shoe.eu, 'IND ' + shoe.inSize],
        note: shoeNote,
        regionsText: 'US ' + shoe.us + ' / UK ' + shoe.uk + ' / EU ' + shoe.eu + ' / IN ' + shoe.inSize,
      },
    };
  }

  function estimateUniversalSize(profile, category) {
    const all = getAllPersonalSizes(profile);
    if (category.includes('shoes')) {
      return {
        label: 'US ' + all.shoes.us,
        altLabels: all.shoes.altLabels,
        regionsText: all.shoes.regionsText,
        note: all.shoes.note,
        score: 91,
        source: 'profile',
      };
    }
    if (category === 'jeans') {
      return {
        label: all.jeans.label,
        altLabels: [all.jeans.label, all.jeans.us, all.jeans.eu, all.jeans.label + ' in'],
        regionsText: all.jeans.regionsText,
        note: all.jeans.note,
        score: 92,
        source: 'profile',
      };
    }
    return {
      label: all.top.label,
      altLabels: [all.top.label, all.top.eu, all.top.inSize, all.top.uk],
      regionsText: all.top.regionsText,
      note: all.top.note,
      score: 92,
      source: 'profile',
    };
  }

  function scoreChart(profile, rows, category) {
    const weights = WEIGHTS[category] || WEIGHTS['t-shirt'];
    const isShoe = category.includes('shoes');
    const widthPad = isShoe && profile.footWidth === 'wide' ? 0.4 : 0;

    const scored = rows.map((row) => {
      let sum = 0;
      let wSum = 0;
      for (const [k, w] of Object.entries(weights)) {
        if (!row[k]) continue;
        const fitOffset = isShoe
          ? 0
          : profile.fitPreference === 'slim'
            ? -1.5
            : profile.fitPreference === 'oversized'
              ? 3.5
              : 0;
        const target = Number(profile[k + 'Cm'] || 0) + fitOffset + (k === 'footLength' ? widthPad : 0);
        const { min, max } = row[k];
        let s = 100;
        if (target >= min && target <= max) {
          const mid = (min + max) / 2;
          const span = Math.max((max - min) / 2, isShoe ? 0.25 : 1);
          s = Math.round(100 - (Math.abs(target - mid) / span) * 5);
        } else if (target > max) {
          s = Math.max(15, Math.round(92 - (target - max) * (isShoe ? 38 : 9)));
        } else {
          s = Math.max(20, Math.round(93 - (min - target) * (isShoe ? 32 : 7)));
        }
        sum += s * w;
        wSum += w;
      }
      return { label: row.label, score: wSum ? Math.round(sum / wSum) : 50 };
    });

    scored.sort((a, b) => b.score - a.score);
    let best = scored[0];
    if (scored[1] && Math.abs(best.score - scored[1].score) <= 6) {
      const iA = rows.findIndex((r) => r.label === best.label);
      const iB = rows.findIndex((r) => r.label === scored[1].label);
      if (iB > iA) best = scored[1];
    }
    const base = estimateUniversalSize(profile, category);
    return {
      best: {
        label: best.label,
        altLabels: [best.label, best.label.replace(/^(US|UK|EU|IN|IND|W)\\s*/i, '').trim()],
        regionsText: base.regionsText,
        note: 'Matched directly against this page size chart (' + rows.length + ' rows).',
        score: best.score,
        source: 'table',
      },
      all: scored,
    };
  }

  global.MeasurelyMatcher = {
    detectCategory,
    parseHtmlTable,
    scoreChart,
    estimateUniversalSize,
    getAllPersonalSizes,
  };
})(window);
`;

  const contentJs = `// Measurely Live Content Script — two-way real-time updates with popup.js
(function () {
  if (window.__measurelyLoaded) return;
  window.__measurelyLoaded = true;

  const DEFAULT_PROFILE = ${JSON.stringify({
    name: seed.name,
    chestCm: seed.chestCm,
    waistCm: seed.waistCm,
    hipCm: seed.hipCm,
    shoulderCm: seed.shoulderCm,
    inseamCm: seed.inseamCm,
    footLengthCm: seed.footLengthCm,
    footWidth: seed.footWidth,
    fitPreference: seed.fitPreference,
  })};

  let currentProfile = DEFAULT_PROFILE;
  let categoryOverride = 'auto';
  let userDismissed = false;
  let highlightedEls = [];

  function clearHighlights() {
    for (const item of highlightedEls) {
      item.el.style.outline = item.prevOutline;
      item.el.style.outlineOffset = item.prevOffset;
      item.el.style.boxShadow = item.prevShadow;
    }
    highlightedEls = [];
  }

  function findSizeTable() {
    const tables = Array.from(document.querySelectorAll('table'));
    return (
      tables.find((t) =>
        /chest|bust|waist|hip|shoulder|inseam|foot|heel|mondo/i.test(t.innerText || t.textContent || '')
      ) || null
    );
  }

  function highlightMatchingSizeButton(primaryLabel, altLabels) {
    clearHighlights();
    const targets = new Set(
      [primaryLabel, ...(altLabels || [])]
        .filter(Boolean)
        .map((s) => String(s).trim().toUpperCase())
    );
    const bare = String(primaryLabel || '')
      .replace(/^(US|UK|EU|IN|IND|W)\\s*/i, '')
      .trim()
      .toUpperCase();
    if (bare) targets.add(bare);

    const selectors = 'button, [role="radio"], [role="option"], label, a, li';
    const nodes = Array.from(document.querySelectorAll(selectors));
    let count = 0;

    for (const el of nodes) {
      if (count >= 2) break;
      if (el.closest('#measurely-live-card')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 18 || rect.width > 180 || rect.height < 18 || rect.height > 72) continue;

      const rawText = (el.innerText || el.getAttribute('aria-label') || '').replace(/\\s+/g, ' ').trim().toUpperCase();
      if (!rawText || rawText.length > 14) continue;

      if (targets.has(rawText)) {
        highlightedEls.push({
          el,
          prevOutline: el.style.outline,
          prevOffset: el.style.outlineOffset,
          prevShadow: el.style.boxShadow,
        });
        el.style.outline = '2.5px solid #1D4ED8';
        el.style.outlineOffset = '2px';
        el.style.boxShadow = '0 0 0 4px rgba(29, 78, 216, 0.18)';
        count++;
      }
    }
    return count;
  }

  function renderFloatingCard(rec, category, highlightedCount) {
    let box = document.getElementById('measurely-live-card');
    if (!box) {
      box = document.createElement('div');
      box.id = 'measurely-live-card';
      box.style.cssText =
        'position:fixed;bottom:20px;right:20px;z-index:2147483647;background:#FFFFFF;color:#111318;' +
        'border:1px solid #CBD1DD;border-radius:12px;padding:14px 16px;box-shadow:0 16px 40px rgba(17,19,24,0.2);' +
        'font-family:system-ui,-apple-system,sans-serif;font-size:13px;width:280px;line-height:1.35;';
      document.body.appendChild(box);
    }

    const catLabel =
      category === 'jeans'
        ? 'Jeans / Bottoms'
        : category.includes('shoes')
          ? 'Footwear'
          : 'Tops / Shirt';

    const statusLine =
      rec.source === 'table'
        ? 'Matched from page size chart'
        : highlightedCount > 0
          ? 'Highlighted matching button on page'
          : 'Open Size Guide for exact brand chart';

    box.innerHTML =
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">' +
        '<span style="font-size:11px;font-weight:700;color:#1D4ED8;">Measurely · ' + catLabel + '</span>' +
        '<button id="measurely-dismiss-btn" type="button" style="border:0;background:transparent;color:#5A6270;cursor:pointer;font-size:16px;line-height:1;padding:0 2px;">×</button>' +
      '</div>' +
      '<div style="display:flex;justify-content:space-between;align-items:baseline;margin-top:6px;">' +
        '<strong style="font-size:20px;font-weight:800;color:#111318;">' + rec.label + '</strong>' +
        '<span style="font-size:12px;font-weight:700;color:#047857;font-family:ui-monospace,monospace;">' + rec.score + '% match</span>' +
      '</div>' +
      '<div style="font-size:11px;color:#5A6270;font-family:ui-monospace,monospace;margin-top:3px;">' + rec.regionsText + '</div>' +
      '<div style="font-size:11px;color:#5A6270;margin-top:6px;padding-top:6px;border-top:1px solid #E2E5EC;">' + statusLine + '</div>';

    const closeBtn = document.getElementById('measurely-dismiss-btn');
    if (closeBtn) {
      closeBtn.onclick = function () {
        userDismissed = true;
        box.remove();
      };
    }
  }

  function isLikelyShoppingPage() {
    const host = location.hostname.toLowerCase();
    if (/amazon|myntra|flipkart|zara|nike|adidas|puma|hm\\.com|uniqlo|ajio|nykaa|asos|shein|shopify|nordstrom|gap|levis|meesho|tatacliq/.test(host)) {
      return true;
    }
    const txt = (document.body?.innerText || '').slice(0, 12000);
    return /add to (cart|bag|basket)|buy now|select size|size guide|size chart/i.test(txt);
  }

  function evaluatePage(forceShow) {
    const title = (document.querySelector('h1')?.innerText || document.title || '').replace(/\\s+/g, ' ').trim();
    const shopping = isLikelyShoppingPage();
    if (!forceShow && (!shopping || userDismissed)) {
      return {
        ok: true,
        isShoppingPage: shopping,
        title: title.slice(0, 80),
        hostname: location.hostname.replace(/^www\\./, ''),
        shown: false,
      };
    }

    if (forceShow) userDismissed = false;

    const category =
      categoryOverride && categoryOverride !== 'auto'
        ? categoryOverride
        : window.MeasurelyMatcher.detectCategory(title + ' ' + location.pathname);

    const tableEl = findSizeTable();
    let rec = null;

    if (tableEl) {
      const parsed = window.MeasurelyMatcher.parseHtmlTable(tableEl);
      if (parsed && parsed.rows.length) {
        const effectiveCat = parsed.isShoe ? 'running_shoes' : category;
        const scored = window.MeasurelyMatcher.scoreChart(currentProfile, parsed.rows, effectiveCat);
        rec = scored.best;
      }
    }

    if (!rec) {
      rec = window.MeasurelyMatcher.estimateUniversalSize(currentProfile, category);
    }

    const highlightedCount = highlightMatchingSizeButton(rec.label, rec.altLabels);
    renderFloatingCard(rec, category, highlightedCount);

    return {
      ok: true,
      isShoppingPage: shopping,
      title: title.slice(0, 80),
      hostname: location.hostname.replace(/^www\\./, ''),
      category,
      rec,
      highlightedCount,
      shown: true,
    };
  }

  // Initial load
  chrome.storage.local.get(['measurelyProfile', 'measurelyCategory'], function (res) {
    if (res.measurelyProfile) currentProfile = { ...currentProfile, ...res.measurelyProfile };
    if (res.measurelyCategory) categoryOverride = res.measurelyCategory;
    evaluatePage(false);
  });

  // Live update whenever popup saves new measurements
  chrome.storage.onChanged.addListener(function (changes, area) {
    if (area !== 'local') return;
    if (changes.measurelyProfile?.newValue) {
      currentProfile = { ...currentProfile, ...changes.measurelyProfile.newValue };
    }
    if (changes.measurelyCategory?.newValue) {
      categoryOverride = changes.measurelyCategory.newValue;
    }
    evaluatePage(false);
  });

  // Direct message from popup.js ("Update Page Live" or real-time slider drag)
  chrome.runtime.onMessage.addListener(function (msg, _sender, sendResponse) {
    if (msg && msg.type === 'MEASURELY_UPDATE') {
      if (msg.profile) currentProfile = { ...currentProfile, ...msg.profile };
      if (msg.categoryOverride) categoryOverride = msg.categoryOverride;
      const result = evaluatePage(Boolean(msg.forceShow));
      sendResponse(result);
      return true;
    }
  });

  // Re-evaluate automatically when user opens a Size Guide modal on Zara, Myntra, Amazon, Flipkart, Nike
  let timer = null;
  const observer = new MutationObserver(function () {
    if (userDismissed) return;
    clearTimeout(timer);
    timer = setTimeout(function () {
      if (findSizeTable()) evaluatePage(false);
    }, 450);
  });
  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }
})();
`;

  const popupHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Measurely</title>
    <link rel="stylesheet" href="popup.css" />
  </head>
  <body>
    <main class="popup">
      <header class="header">
        <h1>Measurely</h1>
        <div class="unit-toggle" role="group" aria-label="Units">
          <button type="button" id="unitCm" class="active">cm</button>
          <button type="button" id="unitIn">in</button>
        </div>
      </header>

      <!-- ALWAYS-VISIBLE LIVE OUTPUT CARD -->
      <section class="result-card" aria-live="polite">
        <div class="result-top">
          <span id="pageLabel" class="page-label">Your recommended sizes</span>
          <span id="matchBadge" class="match-badge"></span>
        </div>
        <div id="primaryOutput" class="primary-output">
          <div class="size-grid">
            <div class="size-box">
              <span class="k">Tops</span>
              <strong id="outTop">L</strong>
              <span id="outTopSub" class="s">EU 52 · IN 42</span>
            </div>
            <div class="size-box">
              <span class="k">Jeans</span>
              <strong id="outJeans">34</strong>
              <span id="outJeansSub" class="s">EU 50 · W34</span>
            </div>
            <div class="size-box">
              <span class="k">Shoes</span>
              <strong id="outShoes">US 9.5</strong>
              <span id="outShoesSub" class="s">UK 8.5 · EU 43</span>
            </div>
          </div>
        </div>
        <div id="pageOutput" class="page-output hidden">
          <div class="hero-size-row">
            <strong id="heroSize" class="hero-size">L</strong>
            <span id="heroRegions" class="hero-regions">US L / UK 42 / EU 52 / IN 42</span>
          </div>
          <p id="heroNote" class="hero-note"></p>
        </div>
      </section>

      <!-- CATEGORY SELECTOR -->
      <div class="cat-tabs" role="group" aria-label="Product category">
        <button type="button" data-cat="auto" class="active">Auto</button>
        <button type="button" data-cat="t-shirt">Top</button>
        <button type="button" data-cat="jeans">Jeans</button>
        <button type="button" data-cat="running_shoes">Shoes</button>
      </div>

      <!-- LIVE MEASUREMENT INPUTS (type OR drag slider) -->
      <section class="controls">
        <div class="field">
          <div class="field-row">
            <label for="chestNum">Chest</label>
            <div class="num-wrap">
              <input type="number" id="chestNum" step="0.5" />
              <span class="unit-lbl">cm</span>
            </div>
          </div>
          <input type="range" min="75" max="135" step="0.5" id="chestRange" />
        </div>

        <div class="field">
          <div class="field-row">
            <label for="waistNum">Waist</label>
            <div class="num-wrap">
              <input type="number" id="waistNum" step="0.5" />
              <span class="unit-lbl">cm</span>
            </div>
          </div>
          <input type="range" min="60" max="125" step="0.5" id="waistRange" />
        </div>

        <div class="field">
          <div class="field-row">
            <label for="footNum">Foot length</label>
            <div class="num-wrap">
              <input type="number" id="footNum" step="0.1" />
              <span class="unit-lbl">cm</span>
            </div>
          </div>
          <input type="range" min="21" max="32" step="0.1" id="footRange" />
        </div>

        <div class="grid2">
          <label class="sel-label">Fit
            <select id="fitPreference">
              <option value="slim">Slim</option>
              <option value="regular">Regular</option>
              <option value="oversized">Oversized</option>
            </select>
          </label>
          <label class="sel-label">Foot width
            <select id="footWidth">
              <option value="narrow">Narrow</option>
              <option value="standard">Standard</option>
              <option value="wide">Wide (+0.5)</option>
            </select>
          </label>
        </div>
      </section>

      <button type="button" id="applyBtn" class="apply-btn">
        Show &amp; highlight on this page
      </button>
      <div class="url-actions">
        <button type="button" id="copyUrlBtn" class="sec-btn">Copy live URL</button>
        <button type="button" id="openWebBtn" class="sec-btn">Open in web app</button>
      </div>
      <p id="statusMsg" class="status-msg"></p>
    </main>
    <script src="matcher.js"></script>
    <script src="popup.js"></script>
  </body>
</html>
`;

  const popupCss = `* { box-sizing: border-box; }
body { margin: 0; width: 332px; font-family: system-ui, -apple-system, sans-serif; background: #F7F8FA; color: #111318; }
.popup { padding: 14px 16px 16px; display: grid; gap: 12px; }
.header { display: flex; justify-content: space-between; align-items: center; }
h1 { margin: 0; font-size: 16px; font-weight: 800; letter-spacing: -0.02em; }
.unit-toggle { display: inline-flex; background: #E2E5EC; padding: 2px; border-radius: 6px; }
.unit-toggle button { border: 0; background: transparent; padding: 3px 9px; font-size: 11px; font-family: ui-monospace, monospace; font-weight: 600; color: #5A6270; border-radius: 4px; cursor: pointer; }
.unit-toggle button.active { background: #FFF; color: #111318; }

.result-card { background: #EFF4FF; border: 1px solid #BFDBFE; border-radius: 10px; padding: 11px 12px; }
.result-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 8px; }
.page-label { font-size: 11px; color: #374151; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.match-badge { font-size: 11px; font-family: ui-monospace, monospace; font-weight: 700; color: #047857; flex-shrink: 0; }

.size-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.size-box { background: #FFF; border: 1px solid #DBEAFE; border-radius: 7px; padding: 7px 6px; text-align: center; display: grid; gap: 1px; }
.size-box .k { font-size: 10px; color: #5A6270; }
.size-box strong { font-size: 15px; font-weight: 800; color: #1D4ED8; font-family: ui-monospace, monospace; }
.size-box .s { font-size: 9.5px; color: #7B8392; font-family: ui-monospace, monospace; }

.hidden { display: none; }
.hero-size-row { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.hero-size { font-size: 24px; font-weight: 800; color: #1D4ED8; font-family: ui-monospace, monospace; }
.hero-regions { font-size: 10.5px; color: #374151; font-family: ui-monospace, monospace; }
.hero-note { margin: 5px 0 0; font-size: 11px; color: #374151; line-height: 1.35; }

.cat-tabs { display: grid; grid-template-columns: repeat(4, 1fr); gap: 4px; background: #E2E5EC; padding: 3px; border-radius: 7px; }
.cat-tabs button { border: 0; background: transparent; padding: 5px 4px; font-size: 11px; font-weight: 600; color: #5A6270; border-radius: 5px; cursor: pointer; }
.cat-tabs button.active { background: #FFF; color: #111318; }

.controls { display: grid; gap: 10px; background: #FFF; border: 1px solid #E2E5EC; border-radius: 10px; padding: 12px; }
.field { display: grid; gap: 4px; }
.field-row { display: flex; justify-content: space-between; align-items: center; font-size: 12px; font-weight: 600; color: #111318; }
.num-wrap { display: inline-flex; align-items: center; gap: 4px; }
.num-wrap input { width: 62px; padding: 3px 6px; border: 1px solid #CBD1DD; border-radius: 5px; font-size: 12px; font-family: ui-monospace, monospace; text-align: right; color: #111318; }
.unit-lbl { font-size: 11px; color: #5A6270; font-family: ui-monospace, monospace; }
input[type="range"] { width: 100%; margin: 0; accent-color: #1D4ED8; cursor: pointer; }

.grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; padding-top: 2px; }
.sel-label { display: grid; gap: 4px; font-size: 11px; font-weight: 600; color: #374151; }
select { padding: 6px 8px; border: 1px solid #CBD1DD; border-radius: 6px; font-size: 12px; background: #FFF; color: #111318; }

.apply-btn { width: 100%; padding: 10px 12px; background: #1D4ED8; color: #FFF; border: 0; border-radius: 8px; font-size: 12.5px; font-weight: 700; cursor: pointer; }
.apply-btn:hover { background: #1E40AF; }
.url-actions { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: -4px; }
.sec-btn { padding: 7px 8px; background: #FFF; color: #111318; border: 1px solid #CBD1DD; border-radius: 7px; font-size: 11px; font-weight: 600; cursor: pointer; }
.sec-btn:hover { background: #EEF0F4; }
.status-msg { margin: -4px 0 0; font-size: 11px; color: #5A6270; text-align: center; min-height: 15px; line-height: 1.35; }
`;

  const popupJs = `const DEFAULT_PROFILE = ${JSON.stringify({
    name: seed.name,
    chestCm: seed.chestCm,
    waistCm: seed.waistCm,
    hipCm: seed.hipCm,
    shoulderCm: seed.shoulderCm,
    inseamCm: seed.inseamCm,
    footLengthCm: seed.footLengthCm,
    footWidth: seed.footWidth,
    fitPreference: seed.fitPreference,
  })};

let profile = { ...DEFAULT_PROFILE };
let unit = 'cm';
let categoryOverride = 'auto';

const chestRange = document.getElementById('chestRange');
const waistRange = document.getElementById('waistRange');
const footRange = document.getElementById('footRange');
const chestNum = document.getElementById('chestNum');
const waistNum = document.getElementById('waistNum');
const footNum = document.getElementById('footNum');
const fitEl = document.getElementById('fitPreference');
const widthEl = document.getElementById('footWidth');
const unitCmBtn = document.getElementById('unitCm');
const unitInBtn = document.getElementById('unitIn');
const applyBtn = document.getElementById('applyBtn');
const statusMsg = document.getElementById('statusMsg');

function toDisplay(cm) {
  return unit === 'in' ? (cm / 2.54).toFixed(1) : Number(cm).toFixed(1);
}
function fromDisplay(val) {
  const n = parseFloat(val);
  if (Number.isNaN(n) || n <= 0) return null;
  return unit === 'in' ? Math.round(n * 2.54 * 10) / 10 : Math.round(n * 10) / 10;
}

function renderPopupSizes(pageResult) {
  const all = window.MeasurelyMatcher.getAllPersonalSizes(profile);
  document.getElementById('outTop').textContent = all.top.label;
  document.getElementById('outTopSub').textContent = 'EU ' + all.top.eu + ' · IN ' + all.top.inSize;
  document.getElementById('outJeans').textContent = all.jeans.label;
  document.getElementById('outJeansSub').textContent = 'EU ' + all.jeans.eu + ' · ' + all.jeans.us;
  document.getElementById('outShoes').textContent = 'US ' + all.shoes.us;
  document.getElementById('outShoesSub').textContent = 'UK ' + all.shoes.uk + ' · EU ' + all.shoes.eu;

  const primaryOutput = document.getElementById('primaryOutput');
  const pageOutput = document.getElementById('pageOutput');
  const pageLabel = document.getElementById('pageLabel');
  const matchBadge = document.getElementById('matchBadge');

  if (pageResult && pageResult.rec) {
    primaryOutput.classList.add('hidden');
    pageOutput.classList.remove('hidden');
    pageLabel.textContent = pageResult.hostname + ' · ' + pageResult.category.replace('_', ' ');
    matchBadge.textContent = pageResult.rec.score + '% match';
    document.getElementById('heroSize').textContent = pageResult.rec.label;
    document.getElementById('heroRegions').textContent = pageResult.rec.regionsText;
    document.getElementById('heroNote').textContent = pageResult.rec.note || '';
  } else {
    primaryOutput.classList.remove('hidden');
    pageOutput.classList.add('hidden');
    pageLabel.textContent = 'Instant sizes for ' + (profile.name || 'you');
    matchBadge.textContent = profile.fitPreference + ' fit';
  }
}

function syncInputs() {
  chestRange.value = profile.chestCm;
  waistRange.value = profile.waistCm;
  footRange.value = profile.footLengthCm;
  chestNum.value = toDisplay(profile.chestCm);
  waistNum.value = toDisplay(profile.waistCm);
  footNum.value = toDisplay(profile.footLengthCm);
  fitEl.value = profile.fitPreference;
  widthEl.value = profile.footWidth;
  unitCmBtn.classList.toggle('active', unit === 'cm');
  unitInBtn.classList.toggle('active', unit === 'in');
  document.querySelectorAll('.unit-lbl').forEach((el) => (el.textContent = unit));
  document.querySelectorAll('.cat-tabs button').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.cat === categoryOverride);
  });
}

async function pushToActiveTab(forceShow) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id || !tab.url || /^(chrome|edge|about|chrome-extension):/i.test(tab.url)) {
      renderPopupSizes(null);
      if (forceShow) {
        statusMsg.textContent = 'Open a shopping site tab (Amazon, Myntra, Zara, Nike, Flipkart) to highlight on page.';
      }
      return;
    }

    const send = () =>
      chrome.tabs.sendMessage(tab.id, {
        type: 'MEASURELY_UPDATE',
        profile,
        categoryOverride,
        forceShow,
      });

    let res;
    try {
      res = await send();
    } catch {
      // Tab was already open before installing extension — inject scripts automatically!
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['matcher.js', 'content.js'],
      });
      res = await send();
    }

    if (res && res.rec) {
      renderPopupSizes(res);
      statusMsg.textContent =
        res.highlightedCount > 0
          ? 'Updated page & highlighted size ' + res.rec.label + ' on ' + res.hostname + '.'
          : 'Showing ' + res.rec.label + ' badge on ' + res.hostname + '. Open Size Guide for exact brand chart.';
    } else {
      renderPopupSizes(null);
      if (forceShow) {
        statusMsg.textContent = 'Badge updated on ' + (res?.hostname || 'page') + '.';
      }
    }
  } catch (err) {
    renderPopupSizes(null);
    if (forceShow) {
      statusMsg.textContent = 'Reload this shopping tab once, then click again.';
    }
  }
}

function saveAndUpdate(forceShow) {
  chrome.storage.local.set({
    measurelyProfile: profile,
    measurelyUnit: unit,
    measurelyCategory: categoryOverride,
  });
  renderPopupSizes(null);
  pushToActiveTab(forceShow);
}

// Slider handlers
chestRange.addEventListener('input', () => {
  profile.chestCm = parseFloat(chestRange.value);
  chestNum.value = toDisplay(profile.chestCm);
  saveAndUpdate(false);
});
waistRange.addEventListener('input', () => {
  profile.waistCm = parseFloat(waistRange.value);
  waistNum.value = toDisplay(profile.waistCm);
  saveAndUpdate(false);
});
footRange.addEventListener('input', () => {
  profile.footLengthCm = parseFloat(footRange.value);
  footNum.value = toDisplay(profile.footLengthCm);
  saveAndUpdate(false);
});

// Direct number typing handlers
chestNum.addEventListener('input', () => {
  const cm = fromDisplay(chestNum.value);
  if (cm !== null) {
    profile.chestCm = cm;
    chestRange.value = Math.min(135, Math.max(75, cm));
    saveAndUpdate(false);
  }
});
waistNum.addEventListener('input', () => {
  const cm = fromDisplay(waistNum.value);
  if (cm !== null) {
    profile.waistCm = cm;
    waistRange.value = Math.min(125, Math.max(60, cm));
    saveAndUpdate(false);
  }
});
footNum.addEventListener('input', () => {
  const cm = fromDisplay(footNum.value);
  if (cm !== null) {
    profile.footLengthCm = cm;
    footRange.value = Math.min(32, Math.max(21, cm));
    saveAndUpdate(false);
  }
});

fitEl.addEventListener('change', () => {
  profile.fitPreference = fitEl.value;
  saveAndUpdate(false);
});
widthEl.addEventListener('change', () => {
  profile.footWidth = widthEl.value;
  saveAndUpdate(false);
});

unitCmBtn.addEventListener('click', () => {
  unit = 'cm';
  syncInputs();
  saveAndUpdate(false);
});
unitInBtn.addEventListener('click', () => {
  unit = 'in';
  syncInputs();
  saveAndUpdate(false);
});

document.querySelectorAll('.cat-tabs button').forEach((btn) => {
  btn.addEventListener('click', () => {
    categoryOverride = btn.dataset.cat;
    syncInputs();
    saveAndUpdate(true);
  });
});

applyBtn.addEventListener('click', () => {
  statusMsg.textContent = 'Updating active tab...';
  saveAndUpdate(true);
});

const WEB_APP_ORIGIN = ${JSON.stringify(
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://ais-pre-ljnnkrhtepzgkqhm47ctyq-147866799662.asia-east1.run.app'
  )};

document.getElementById('copyUrlBtn').addEventListener('click', async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url || /^(chrome|edge|about|chrome-extension):/i.test(tab.url)) {
      statusMsg.textContent = 'Open a shopping site tab first to copy its URL.';
      return;
    }
    await navigator.clipboard.writeText(tab.url);
    statusMsg.textContent = 'Copied live URL — paste it into Measurely web app.';
  } catch {
    statusMsg.textContent = 'Could not access clipboard. Copy URL from address bar.';
  }
});

document.getElementById('openWebBtn').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const target =
    tab?.url && /^https?:/i.test(tab.url)
      ? WEB_APP_ORIGIN + '/?url=' + encodeURIComponent(tab.url)
      : WEB_APP_ORIGIN;
  chrome.tabs.create({ url: target });
});

// Boot
chrome.storage.local.get(
  ['measurelyProfile', 'measurelyUnit', 'measurelyCategory'],
  (stored) => {
    if (stored.measurelyProfile) profile = { ...profile, ...stored.measurelyProfile };
    if (stored.measurelyUnit) unit = stored.measurelyUnit;
    if (stored.measurelyCategory) categoryOverride = stored.measurelyCategory;
    syncInputs();
    renderPopupSizes(null);
    pushToActiveTab(false);
  }
);
`;

  const readmeMd = `# Measurely - Live Size Finder v1.2.0

## What's New in v1.2.0
- Always shows live Tops, Jeans, and Shoes recommendations directly inside the extension popup as you type or slide measurements.
- Automatically injects into already-open shopping tabs when you click **Show & highlight on this page** (no tab reload needed).
- Supports cm / in switching and direct number typing beside every slider.

## Install / Update
1. Unzip this folder.
2. Open \`chrome://extensions\` and turn on **Developer mode**.
3. Remove the older Measurely version (if loaded), click **Load unpacked**, and select this unzipped folder.
4. Click the Measurely icon on any shopping site to see instant output and highlight your size button live.
`;

  return [
    {
      path: 'manifest.json',
      language: 'json',
      summary: 'Manifest V3 with storage, activeTab, and scripting permissions.',
      content: JSON.stringify(manifestObj, null, 2),
    },
    {
      path: 'matcher.js',
      language: 'javascript',
      summary: 'Shared HTML table parser and instant personal size calculator.',
      content: matcherJs,
    },
    {
      path: 'content.js',
      language: 'javascript',
      summary: 'Two-way live message handler, size button highlighter, and floating badge.',
      content: contentJs,
    },
    {
      path: 'popup.html',
      language: 'html',
      summary: 'Popup with live size output card, cm/in toggle, sliders, and Apply button.',
      content: popupHtml,
    },
    {
      path: 'popup.js',
      language: 'javascript',
      summary: 'Instant popup output + automatic script injection into active shopping tabs.',
      content: popupJs,
    },
    {
      path: 'popup.css',
      language: 'css',
      summary: 'Clean 332px popup stylesheet.',
      content: popupCss,
    },
    {
      path: 'README.md',
      language: 'markdown',
      summary: 'Install and update guide.',
      content: readmeMd,
    },
  ];
}

export async function downloadExtensionZip(
  spec: SpecDecisionState,
  initialProfile?: MeasurementProfile
): Promise<void> {
  const zip = new JSZip();
  const files = buildExtensionFiles(spec, initialProfile);
  for (const file of files) {
    zip.file(file.path, file.content);
  }
  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/zip',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `measurely-live-extension.zip`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
