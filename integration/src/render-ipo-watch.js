'use strict';

// Deterministic IPO Watch image HTML (1080 × 1350). Rendered to PNG by Gotenberg; values are never invented.
const fs = require('node:fs');
const path = require('node:path');
const { paginate } = require('./report-modification');

const ASSETS = path.join(__dirname, '..', 'assets');
const asset = name => `data:image/png;base64,${fs.readFileSync(path.join(ASSETS, name)).toString('base64')}`;
const BULL = asset('header-bull.png');
const BARS = asset('header-bars.png');

const PRIORITY_COLORS = ['#087967', '#9a4517', '#2559aa', '#744198'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const has = value => Number.isFinite(value);
const NA = '<span class="na">N/A</span>';
const grouped = (value, digits = 0) => value.toLocaleString('en-IN', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const inr = value => (has(value) ? `₹ ${grouped(value, Number.isInteger(value) ? 0 : 2)}` : NA);
const crore = value => (has(value) ? `₹ ${grouped(value, 2)} Cr` : NA);
const times = value => (has(value) ? `${value.toFixed(2)}x` : NA);
const shares = value => (has(value) ? grouped(value) : NA);

function parts(isoDate) {
  const [year, month, day] = String(isoDate).slice(0, 10).split('-').map(Number);
  return { year, month, day, weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay() };
}

function displayDate(isoDate) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(String(isoDate ?? ''))) return NA;
  const { year, month, day } = parts(isoDate);
  return `${day} ${MONTHS[month - 1]} ${year}`;
}

function ordinal(day) {
  if (day % 100 >= 11 && day % 100 <= 13) return `${day}th`;
  return `${day}${{ 1: 'st', 2: 'nd', 3: 'rd' }[day % 10] ?? 'th'}`;
}

function imageFilename(reportDate, version, page) {
  const { year, month, day } = parts(reportDate);
  return `IPO Watch_Gowtham_${ordinal(day)}_${MONTHS[month - 1]}_${year}${page > 1 ? `_p${page}` : ''}${version > 1 ? `_v${version}` : ''}.png`;
}

function initials(name) {
  const words = String(name).replace(/\b(ltd|limited|india|pvt|private)\b\.?/gi, '').split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map(word => word[0].toUpperCase()).join('') || '?';
}

const icon = {
  cal: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
  tag: '<svg viewBox="0 0 24 24"><path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/></svg>',
  coins: '<svg viewBox="0 0 24 24"><ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/></svg>',
  doc: '<svg viewBox="0 0 24 24"><path d="M6 2h9l5 5v15H6z"/><path d="M9 12h7M9 16h7"/></svg>',
  people: '<svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.5"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><circle cx="17" cy="9" r="2.5"/><path d="M17 14c3 0 5 2 5 5"/></svg>',
  clock: '<svg viewBox="0 0 24 24"><path d="M6 2h12M6 22h12M7 2c0 6 10 6 10 10S7 16 7 22M17 2c0 6-10 6-10 10s10 4 10 10"/></svg>',
  rupee: '<svg viewBox="0 0 24 24"><path d="M6 4h12M6 9h12M9 4c5 0 6 5 0 5H6l9 11"/></svg>',
  warn: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 7v6M12 16.5v.5"/></svg>',
};

const STYLE = `
@import url('https://fonts.googleapis.com/css2?family=Poppins:wght@500;600;700;800&display=block');
*{box-sizing:border-box;margin:0;padding:0}
html,body{width:1080px;height:1350px;background:#eaf3fb}
body{font-family:Poppins,Arial,sans-serif;color:#112843;font-variant-numeric:tabular-nums}
.page{width:1080px;height:1350px;padding:18px 20px;display:flex;flex-direction:column;gap:12px;overflow:hidden;
  --line:#c9ddec;--muted:#37536f;--tint:#eef7ff;--navy:#102d50;
  background:radial-gradient(ellipse at 100% 0%,#d1edff,transparent 62%),linear-gradient(155deg,#f3f9ff,#e7f1f9)}
svg{width:26px;height:26px;fill:none;stroke:#1678a0;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;flex:none}
.na{color:#526e89}
header{position:relative;height:188px;flex:none;overflow:hidden;border-radius:22px;color:#fff;
  background:linear-gradient(104deg,#102741 22%,#17476b 76%,#086d72)}
header .bars{position:absolute;left:14px;top:13px;height:138px;border-radius:12px}
header .bull{position:absolute;left:595px;top:-4px;height:192px;-webkit-mask-image:radial-gradient(ellipse at 55% 55%,#000 55%,transparent 74%)}
header h1{position:absolute;left:148px;top:8px;font-size:78px;font-weight:800;letter-spacing:-2px;line-height:1.1}
header h1 .ipo{color:#ffd46c}
header h1 .watch{color:#fff}
header .view{position:absolute;left:153px;top:103px;padding:3px 16px;border-radius:10px;
  font-size:25px;font-weight:700;color:#073d37;background:#97f0cc}
header .count{position:absolute;left:153px;top:153px;font-size:22px;font-weight:600;color:#e5f3ff}
header .date{position:absolute;right:15px;top:65px;display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid #ffdc86;border-radius:14px;
  background:#123653;font-size:21px;font-weight:700;line-height:1.25}
header .date svg{width:35px;height:35px;stroke:#ffd46c}
header .date small{display:block;font-size:20px;font-weight:500}
header .pager{position:absolute;right:16px;top:16px;font-size:18px;font-weight:600;color:#e5f3ff}
.card{flex:none;border-radius:20px;border:1px solid var(--line);border-top:4px solid var(--accent);padding:12px 14px;display:grid;gap:8px;
  background:#fff;box-shadow:0 5px 14px #234a7015}
.multi .card{height:274px;grid-template-columns:268px 1fr;grid-template-rows:1fr auto}
.ident{grid-row:1/3;display:flex;flex-direction:column;gap:8px}
.rankrow{display:flex;align-items:center;gap:12px}
.rank{width:52px;height:52px;border-radius:15px;display:grid;place-items:center;font-size:30px;font-weight:800;color:#533000;
  background:#ffdc86}
.prio{padding:4px 14px;border-radius:10px;font-size:22px;font-weight:800;letter-spacing:.5px;background:var(--accent);color:#fff;border:1px solid rgba(255,255,255,.25)}
.who{display:flex;align-items:center;gap:12px}
.logo,.logo-img{width:84px;height:84px;flex:none;border-radius:16px;background:#fff}
.logo{display:grid;place-items:center;font-size:30px;font-weight:800;color:#0d1829;background:#e9eef5}
.logo-img{object-fit:contain;padding:6px}
.name{font-size:25px;font-weight:700;line-height:1.15}
.pill{align-self:flex-start;padding:3px 12px;border-radius:10px;border:1px solid #b4d9ce;background:#e7f6ee;color:#145443;font-size:17px;font-weight:700}
.rating{align-self:flex-start;display:grid;gap:4px;padding:6px 10px;border:1px solid #efcc98;border-radius:11px;background:#fff5e6;color:#743716}
.rating-label{font-size:14px;font-weight:800;line-height:1.2}
.badges{display:flex;gap:6px;align-items:stretch;align-self:flex-start}
.badges .rating{padding:6px 8px}
.score{justify-items:center;border-color:#b4d9ce;background:#e7f6ee;color:#145443}
.score-value{font-size:19px;font-weight:800}
.flames{display:flex;align-items:center;gap:2px}
.flames .flame{width:20px;height:20px;stroke:#9b7d63;stroke-width:1.5}
.flames .filled{fill:#f47720;stroke:#ad4613}
.flames .flame-core{fill:#ffdc75;stroke:none}
.rating-count{font-size:17px;font-weight:800;margin-left:5px}
.cols{display:grid;grid-template-columns:1fr 1fr 1.2fr;border-left:1px solid var(--line)}
.col{padding:0 10px;border-right:1px solid var(--line);display:flex;flex-direction:column;gap:4px}
.col:last-child{border-right:0}
.lbl{display:flex;align-items:center;gap:7px;font-size:17px;color:var(--muted);font-weight:600}
.val{font-size:19px;font-weight:600;line-height:1.25}
.big{font-size:34px;font-weight:800;line-height:1.05;color:#075c70}
.urgent{white-space:nowrap;display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:9px;font-size:16px;font-weight:800;color:#992f22;
  background:#fff0eb;border:1px solid #edb4a9;align-self:flex-start}
.urgent svg{width:20px;height:20px;stroke:#992f22}
.split{border-top:1px solid var(--line);padding-top:4px}
.inl{font-size:17px;font-weight:600;white-space:nowrap}.inl span{color:var(--muted);font-weight:500}
.strip{display:grid;grid-template-columns:1.6fr 1fr 1fr 1fr;border:1px solid var(--line);border-radius:12px;background:var(--tint)}
.strip>div{padding:3px 12px;border-right:1px solid var(--line);text-align:center}
.strip>div:first-child{display:flex;align-items:center;gap:12px;text-align:left}
.strip>div:last-child{border-right:0}
.strip .lbl{justify-content:center}
.strip .val{font-size:26px;font-weight:700}
.qib{color:#234f9d}.nii{color:#873874}.retail{color:#0c7058}
.capital{flex:none;display:grid;grid-template-columns:1.2fr 1fr;border:1px solid #e8c46a;border-radius:16px;padding:10px 18px;gap:14px;background:#fff6dd;color:#503714}
.capital .total{display:flex;align-items:center;gap:16px;border-right:1px solid #e3ca89}
.capital .total svg{width:58px;height:58px;padding:12px;border-radius:15px;background:#ffdc86;stroke:#744300}
.capital h3{font-size:19px;font-weight:700;letter-spacing:.5px}
.capital .sum{font-size:44px;font-weight:800;color:#764000;line-height:1.1}
.capital .break{font-size:17px;font-weight:600;color:#694514}
.capital .note{display:flex;gap:12px;align-items:center;color:#624717;font-size:17px;line-height:1.35}
.capital .note svg{width:36px;height:36px;stroke:#9b5700}
footer{margin-top:auto;flex:none;border:1px solid var(--line);border-radius:16px;padding:11px 16px;background:#fff;color:var(--muted)}
.sources{display:grid;grid-template-columns:auto 1.2fr 1fr;gap:12px 20px;align-items:center}
.sources h2{font-size:19px;color:var(--navy)}
.source{display:flex;gap:3px 10px;align-items:baseline;flex-wrap:wrap;border-left:1px solid var(--line);padding-left:15px;font-size:17px}
.source a{color:#0b6091;font-weight:800;text-decoration:underline;text-underline-offset:3px}
.source-note{margin-top:8px;font-size:15px;color:var(--muted);line-height:1.35}
.page.single{justify-content:space-between}.single footer{margin-top:0}
.single .cols{grid-template-columns:1fr 1fr}
.single .card{grid-template-columns:270px 1fr;grid-template-rows:1fr auto;min-height:330px;padding:20px 18px;gap:14px}
.single .ident{align-items:center;text-align:center;justify-content:center}
.single .logo,.single .logo-img{width:116px;height:116px;font-size:44px}
.single .logo-img{width:176px;height:100px;padding:8px;border:1px solid var(--line);border-radius:16px}
.single .name{font-size:28px}
.single .pill,.single .rating,.single .badges{align-self:center}
.single .col{padding:0 16px;gap:6px}
.single .col .lbl{font-size:20px}
.single .col .val{font-size:23px}
.single .col .big{font-size:48px}
.facts{display:grid;grid-template-columns:repeat(6,1fr);border:1px solid var(--line);border-radius:12px;background:var(--tint)}
.facts>div{padding:5px 9px;border-right:1px solid var(--line)}
.facts>div:last-child{border-right:0}
.facts .val{font-size:16px}.facts .lbl{font-size:14px}
.facts.three{grid-template-columns:repeat(3,1fr)}
.facts.three>div{padding:10px 16px}.facts.three .lbl{font-size:17px}.facts.three .val{font-size:26px}
.panel{flex:none;border:1px solid var(--line);border-top:4px solid #1978a6;border-radius:18px;padding:18px;background:#fff}
.panel .head{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}
.panel h2{display:flex;align-items:center;gap:12px;font-size:24px;font-weight:700;line-height:1.2}
.panel h2 small{display:block;font-size:16px;font-weight:500;color:var(--muted)}
.panel .tot{display:flex;align-items:center;gap:14px;white-space:nowrap;border-radius:12px;padding:3px 14px;font-size:21px;font-weight:700;
  color:#064966;background:#d7f0ff}
.panel .tot b{font-size:43px;color:#075376}
.cats{display:grid;border:1px solid var(--line);border-radius:12px;background:var(--tint)}
.cats>div{text-align:center;padding:10px 5px;border-right:1px solid var(--line)}
.cats>div:last-child{border-right:0}
.cats .lbl{justify-content:center;font-weight:700;font-size:18px;min-height:38px;text-align:center}
.cats .val{font-size:30px;font-weight:700}
.lower{flex:none;display:grid;grid-template-columns:1fr 1fr;gap:14px}
.box{border:1px solid var(--line);border-radius:16px;padding:14px 16px;background:#fff}
.capital.box{border-color:#e8c46a;background:#fff6dd}
.box h2{display:flex;gap:10px;align-items:center;font-size:22px;font-weight:700;margin-bottom:8px}
table{width:100%;border-collapse:collapse;font-size:19px}
td{padding:7px 10px;border:1px solid var(--line)}
tr:nth-child(odd){background:var(--tint)}
td:last-child{text-align:right;font-weight:600}
`;

function header(report, count, pageIndex, pageCount) {
  const date = parts(report.reportDate);
  const title = report.titleOverride ? `<span class="watch">${escape(report.titleOverride)}</span>` : '<span class="ipo">IPO</span> <span class="watch">WATCH</span>';
  return `<header>
    <img class="bars" src="${BARS}"><img class="bull" src="${BULL}">
    <h1 style="${report.titleOverride ? 'font-size:64px;top:22px' : ''}">${title}</h1>
    <div class="view">Gowthamora's view</div>
    <div class="count">${count} Qualified IPO${count === 1 ? '' : 's'} Closing Today</div>
    ${pageCount > 1 ? `<div class="pager">Page ${pageIndex + 1}/${pageCount}</div>` : ''}
    <div class="date">${icon.cal}<div>${displayDate(report.reportDate)}<small>(${WEEKDAYS[date.weekday]})</small></div></div>
  </header>`;
}

function priceColumn(ipo) {
  return `<div class="col">
      <div class="lbl">${icon.tag}${escape(ipo.priceLabel)}</div><div class="big">${inr(ipo.price)}</div>
      <div class="lbl split">${icon.coins}Lot Size</div><div class="big">${shares(ipo.lotSizeShares)}${has(ipo.lotSizeShares) ? '<span class="val"> shares</span>' : ''}</div>
    </div>`;
}

function datesColumn(ipo) {
  return `<div class="col">
      <div class="lbl">${icon.cal}Issue Dates</div>
      <div class="val">${displayDate(ipo.issueDates.open)} –<br>${displayDate(ipo.issueDates.close)}</div>
      <div class="urgent">${icon.clock}CLOSES TODAY</div>
    </div>`;
}

function sizeColumn(ipo) {
  return `<div class="col">
      <div class="lbl">${icon.doc}Total Issue Size</div><div class="val">${crore(ipo.totalIssueSizeInrCrore)}</div>
      <div class="inl split"><span>Fresh Issue:</span> ${crore(ipo.freshIssueInrCrore)}</div>
      <div class="inl split"><span>OFS:</span> ${crore(ipo.offerForSaleInrCrore)}</div>
    </div>`;
}

// Only a validated raster data URI is ever placed in the page; anything else falls back to initials.
const SAFE_LOGO = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

function logoTile(ipo) {
  return SAFE_LOGO.test(ipo.logoDataUri ?? '')
    ? `<img class="logo-img" src="${ipo.logoDataUri}" alt="">`
    : `<div class="logo">${escape(initials(ipo.name))}</div>`;
}

function scoreBox(score) {
  return score?.total > 0
    ? `<div class="rating score"><div class="rating-label">Rule score</div><div class="score-value">${score.passed}/${score.total}</div></div>`
    : '';
}

function issuerBadge(ipo) {
  return `<div class="badges">${ratingBadge(ipo)}${scoreBox(ipo.score)}</div>`;
}

function ratingBadge(ipo) {
  const rating = ipo.investorGainRating;
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return '<div class="pill">Mainboard IPO</div>';
  const flames = Array.from({ length: 5 }, (_, index) => {
    const filled = index < rating;
    return `<svg class="flame ${filled ? 'filled' : 'empty'}" viewBox="0 0 24 24"><path d="M12 2c2 3 2 5 1 8 1.5-.5 2.5-2 3-4 2.5 2.3 4 5 4 8a8 8 0 0 1-16 0c0-3.3 1.7-6.3 4.5-8.5-.4 2.8.1 4.2 1.5 5.5 1-4 2-6 2-9Z"/>${filled ? '<path class="flame-core" d="M13 12c0 3 3 3 3 6a3.5 3.5 0 0 1-7 0c0-2 1-3.5 2.5-4.5-.2 1 .1 2 .7 2.5.8-1 1.1-2.5.8-4Z"/>' : ''}</svg>`;
  }).join('');
  return `<div class="rating" role="img" aria-label="InvestorGain rating: ${rating} out of 5 flames">
      <div class="rating-label" aria-hidden="true">InvestorGain rating</div>
      <div class="flames" aria-hidden="true">${flames}<span class="rating-count">${rating}/5</span></div>
    </div>`;
}

function identity(ipo, rank) {
  return `<div class="ident">
      <div class="rankrow"><div class="rank">${rank}</div><div class="prio">PRIORITY ${rank}</div></div>
      <div class="who">${logoTile(ipo)}<div class="name">${escape(ipo.name)}</div></div>
      ${issuerBadge(ipo)}
    </div>`;
}

function multiCard(ipo, rank) {
  const accent = PRIORITY_COLORS[Math.min(rank, PRIORITY_COLORS.length) - 1];
  return `<article class="card" style="--accent:${accent}">
    ${identity(ipo, rank)}
    <div class="cols">${datesColumn(ipo)}${priceColumn(ipo)}${sizeColumn(ipo)}</div>
    <div class="strip">
      <div>${icon.people}<div><div class="lbl">Total Subscription</div><div class="val">${times(ipo.subscription.totalTimes)}</div></div></div>
      <div><div class="lbl qib">QIB</div><div class="val qib">${times(ipo.subscription.qib)}</div></div>
      <div><div class="lbl nii">NII</div><div class="val nii">${times(ipo.subscription.nii)}</div></div>
      <div><div class="lbl retail">Retail</div><div class="val retail">${times(ipo.subscription.retail)}</div></div>
    </div>
  </article>`;
}

function capitalBox(ipos) {
  const amounts = ipos.map(ipo => ipo.oneLotAmountInr);
  const complete = amounts.every(has);
  const total = complete ? amounts.reduce((sum, value) => sum + value, 0) : null;
  const single = ipos.length === 1 && has(ipos[0].price) && has(ipos[0].lotSizeShares) && ipos[0].price * ipos[0].lotSizeShares === amounts[0];
  const breakdown = single ? `(${inr(ipos[0].price)} × ${shares(ipos[0].lotSizeShares)} shares)` : `(${amounts.map(inr).join(' + ')})`;
  return `<section class="capital">
    <div class="total">${icon.rupee}<div><h3>${ipos.length === 1 ? 'ONE LOT CAPITAL' : 'TOTAL CAPITAL FOR 1 LOT EACH'}</h3>
      <div class="sum">${inr(total)}</div>${complete ? `<div class="break">${breakdown}</div>` : ''}</div></div>
    <div class="note">${icon.warn}<div>Funds may remain blocked until allotment and unblocking are complete.</div></div>
  </section>`;
}

const FOOTER = `<footer>
    <div class="sources">
      <h2>Sources</h2>
      <div class="source"><a href="https://www.chittorgarh.com/report/ipo-in-india-list-main-board-sme/82/mainboard/">Chittorgarh</a><span>IPO details and subscriptions</span></div>
      <div class="source"><a href="https://www.investorgain.com/report/ipo-gmp-live/331/">InvestorGain</a><span>IPO screening ratings</span></div>
    </div>
    <p class="source-note">Rule score: QIB demand, income and profit growth, ROE, debt, OFS share and P/E. Verify figures with the IPO prospectus and official exchange data. For information only.</p>
  </footer>`;

function singleBody(ipo) {
  const cats = ipo.subscription.categories.filter(category => !/^total$/i.test(category.label));
  const palette = ['#234f9d', '#873874', '#1b5d82', '#813757', '#0c7058', '#314b87', '#7a4e13', '#374d68'];
  return `<article class="card" style="--accent:${PRIORITY_COLORS[0]}">
      <div class="ident"><div class="rankrow"><div class="rank">1</div><div class="prio">PRIORITY 1</div></div>
        ${logoTile(ipo)}<div class="name">${escape(ipo.name)}</div>${issuerBadge(ipo)}</div>
      <div class="cols">${datesColumn(ipo)}${priceColumn(ipo)}</div>
      <div class="facts three">
        <div><div class="lbl">Total Issue Size</div><div class="val">${crore(ipo.totalIssueSizeInrCrore)}</div></div>
        <div><div class="lbl">Fresh Issue</div><div class="val">${crore(ipo.freshIssueInrCrore)}</div></div>
        <div><div class="lbl">OFS</div><div class="val">${crore(ipo.offerForSaleInrCrore)}</div></div>
      </div>
    </article>
    <section class="panel">
      <div class="head"><h2>${icon.people}<div>IPO Subscription Status<small>As per source: ${escape(ipo.subscription.asOfText ?? 'latest available data')}</small></div></h2>
        <div class="tot">Total Subscription<b>${times(ipo.subscription.totalTimes)}</b></div></div>
      <div class="cats" style="grid-template-columns:repeat(${Math.max(cats.length, 1)},1fr)">
        ${cats.length ? cats.map((category, index) => `<div><div class="lbl" style="color:${palette[index % palette.length]}">${escape(category.label)}</div>
          <div class="val" style="color:${palette[index % palette.length]}">${times(category.times)}</div></div>`).join('') : `<div><div class="val">${NA}</div></div>`}
      </div>
    </section>
    <div class="lower">
      <div class="box"><h2>${icon.cal}IPO Timetable</h2><table>
        <tr><td>IPO Open</td><td>${displayDate(ipo.issueDates.open)}</td></tr>
        <tr><td>IPO Close</td><td>${displayDate(ipo.issueDates.close)}</td></tr>
        <tr><td>Listing</td><td>${displayDate(ipo.issueDates.listing)}</td></tr></table></div>
      ${capitalBox([ipo]).replace('class="capital"', 'class="capital box" style="grid-template-columns:1fr;gap:10px"').replace('class="total"', 'class="total" style="border:0"')}
    </div>`;
}

function document(body, layout) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>IPO Watch | Gowthamora's view</title><style>${STYLE}</style></head><body><div class="page ${layout}">${body}${FOOTER}</div></body></html>`;
}

// report: { reportDate, qualified[], titleOverride, version }
function renderPages(report) {
  const ipos = report.qualified;
  const version = Number(report.version ?? 1);
  if (ipos.length === 1) {
    return [{ html: document(header(report, 1, 0, 1) + singleBody(ipos[0]), 'single'), filename: imageFilename(report.reportDate, version, 1) }];
  }
  const pages = paginate(ipos);
  let rank = 0;
  return pages.map((page, index) => {
    const cards = page.map(ipo => multiCard(ipo, (rank += 1))).join('');
    const capital = index === pages.length - 1 ? capitalBox(ipos) : '';
    return { html: document(header(report, ipos.length, index, pages.length) + cards + capital, 'multi'), filename: imageFilename(report.reportDate, version, index + 1) };
  });
}

function caption(report) {
  const list = report.qualified.map((ipo, index) => `#${index + 1} ${ipo.name}`).join('\n');
  return `IPO Watch · ${displayDate(report.reportDate)} · v${Number(report.version ?? 1)}\n${list}\nReply "help" to change the order.`;
}

module.exports = { caption, imageFilename, renderPages };
