'use strict';

// Legacy mode: inventory costs are always CNY. Scheme A (settings.baseCurrency): inventory costs are always the base currency.
const money = require('./tax-money');
const currencies = Object.freeze({
  CNY: ['人民币', '¥', 'zh-CN'], USD: ['美元', 'US$', 'en-US'],
  EUR: ['欧元', '€', 'de-DE'], HKD: ['港币', 'HK$', 'zh-HK'],
  JPY: ['日元', 'JP¥', 'ja-JP'], GBP: ['英镑', '£', 'en-GB'],
  KRW: ['韩元', '₩', 'ko-KR'], SGD: ['新加坡元', 'S$', 'en-SG'],
  AUD: ['澳元', 'A$', 'en-AU'], PHP: ['菲律宾比索', '₱', 'en-PH'],
  KES: ['肯尼亚先令', 'KSh', 'en-KE'],
});
function clean(raw) {
  if (raw === null || raw === false || (raw && typeof raw === 'object' && !Array.isArray(raw) && raw.disabled === true)) return null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('币种配置格式不正确');
  const purchase = String(raw.purchase || 'CNY').toUpperCase();
  const salesCur = String(raw.sales || '').toUpperCase();
  if (purchase !== 'CNY' || !salesCur || salesCur === 'CNY' || !currencies[salesCur]) throw new Error('采购/入库币种须为 CNY，销售币种须为有效外币（如 PHP / USD / EUR 等）');
  const rawRate = raw.rate ?? raw.cnyToPhp;
  const value = String(rawRate ?? '').trim();
  if (!/^\d+(?:\.\d{1,6})?$/.test(value) || !(Number(value) > 0 && Number(value) <= 1000000)) throw new Error(`汇率须为大于 0、不超过 1000000 且最多六位小数的数值（1 CNY = ? ${salesCur}）`);
  const num = Number(value);
  return { purchase: 'CNY', sales: salesCur, rate: num, cnyToPhp: num };
}
const sales = settings => base(settings) || settings.currency?.sales || 'CNY';
function kind(settings, name, o = {}) {
  if (o.currency) return o.currency;
  if (base(settings)) return base(settings);
  if (/^sales/.test(name) || name === 'quotation') return sales(settings);
  if (name === 'out' && (o.srcOrderKind === 'sales' || o.items?.some(i => i.sale != null))) return sales(settings);
  return 'CNY';
}
function finance(settings, f) {
  if (base(settings)) return f.currency || base(settings);
  return f.currency || (f.partyType === 'customer' || ['销售收款','销售退款','销售定金','客户预收款'].includes(f.category) ? sales(settings) : 'CNY');
}
function resolveRate(from, to, settings, fallbackRate = 0) {
  const foreign = from === 'CNY' ? to : to === 'CNY' ? from : '';
  if (!foreign || !currencies[foreign]) return 0;
  const active = settings?.currency?.sales;
  const activeRate = Number(settings?.currency?.rate ?? settings?.currency?.cnyToPhp);
  if (active === foreign && activeRate > 0) return activeRate;
  const fb = Number(fallbackRate);
  if (Number.isFinite(fb) && fb > 0 && fb <= 1000000) return fb;
  const hist = Number(settings?.historicalRates?.[foreign]);
  if (Number.isFinite(hist) && hist > 0 && hist <= 1000000) return hist;
  return 0;
}
function convertCents(cents, from, to, settings, fallbackRate = 0) {
  if (!Number.isSafeInteger(cents)) throw new Error('换算金额须为安全整数分');
  if (from === to) return cents;
  const b = base(settings);
  if (b) {
    // 方案 A：fallbackRate 为单据汇率（1 非本位币 = ? 本位币）
    const fb = Number(fallbackRate) > 0 ? Number(fallbackRate) : 0;
    const rf = from === b ? 1 : (to === b && fb) || latestRate(settings, from);
    const rt = to === b ? 1 : (from === b && fb) || latestRate(settings, to);
    if (!(rf > 0) || !(rt > 0)) throw new Error('未配置 '+from+' → '+to+' 汇率');
    return fromBaseCents(toBaseCents(cents, rf), rt);
  }
  const r = resolveRate(from, to, settings, fallbackRate);
  if (!(r > 0)) throw new Error('未配置 '+from+' → '+to+' 汇率');
  const rate = BigInt(Math.round(r * 1000000));
  const num = BigInt(Math.abs(cents)) * (from === 'CNY' ? rate : 1000000n), den = from === 'CNY' ? 1000000n : rate;
  const result = (cents < 0 ? -1 : 1) * Number((num + den / 2n) / den);
  if (!Number.isSafeInteger(result)) throw new Error('换算金额超出精确范围');
  return result;
}
const convert = (amount, from, to, settings, fallbackRate = 0) => convertCents(money.cents(Number(amount).toFixed(6)), from, to, settings, fallbackRate) / 100;
const unit = (amount, from, to, settings, fallbackRate = 0) => convertCents(Math.round(Number(amount)*10000),from,to,settings,fallbackRate)/10000;
/* ---------- 方案 A：账套本位币 + 逐单币种/汇率 ----------
 * settings.baseCurrency 存在即启用方案 A（与旧版 settings.currency「采购 CNY / 销售外币」互斥）。
 * settings.fxRates = { USD: { rate, updatedAt, updatedBy, source } }，rate = 1 外币 = ? 本位币。
 * 单据记 currency + fxRate（同口径：1 单据币 = fxRate 本位币）；库存成本、成本层、利润报表一律本位币。
 * 旧账套未设置 baseCurrency 时以上函数全部回落到旧逻辑，不改写任何旧数据。 */
const RATE_RE = /^\d+(?:\.\d{1,6})?$/;
const SEED_RATES = Object.freeze({ KES: { USD: 129, CNY: 18 } });
const SEED_DATE = '2026-12-21';
function base(settings) { const b = settings?.baseCurrency; return b && currencies[b] ? b : null; }
const isMulti = settings => !!base(settings);
const reportBase = settings => base(settings) || 'CNY';
function cleanRate(raw, label = '汇率') {
  const value = String(raw ?? '').trim();
  if (!RATE_RE.test(value) || !(Number(value) > 0 && Number(value) <= 1000000)) throw new Error(`${label}须为大于 0、不超过 1000000 且最多六位小数的数值`);
  return Number(value);
}
function latestRate(settings, cur) {
  const b = base(settings); if (!b || !cur) return 0;
  if (cur === b) return 1;
  const r = Number(settings?.fxRates?.[cur]?.rate);
  return Number.isFinite(r) && r > 0 ? r : 0;
}
// 单据汇率：优先单据自身 fxRate；旧版 CNY→外币 exchangeRate 仅在本位币为 CNY 时取倒数兼容；最后才用最新汇率兜底（标记 estimated）。
function docRateInfo(settings, doc = {}, cur) {
  const b = base(settings); cur = cur || doc.currency || b;
  if (!b) return { rate: 0, estimated: true };
  if (cur === b) return { rate: 1, estimated: false };
  const own = Number(doc.fxRate);
  if (Number.isFinite(own) && own > 0 && (!doc.baseCurrency || doc.baseCurrency === b)) return { rate: own, estimated: false };
  const legacy = Number(doc.exchangeRate);
  if (b === 'CNY' && doc.currency === cur && Number.isFinite(legacy) && legacy > 0) return { rate: 1 / legacy, estimated: false };
  return { rate: latestRate(settings, cur), estimated: true };
}
const docRate = (settings, doc, cur) => docRateInfo(settings, doc, cur).rate;
// 原币分 × 汇率 → 本位币分（BigInt，四舍五入远离零）
function toBaseCents(cents, rate) {
  if (!Number.isSafeInteger(cents)) throw new Error('换算金额须为安全整数分');
  if (rate === 1) return cents;
  if (!(rate > 0)) throw new Error('缺少汇率，不能折算本位币');
  const r = BigInt(Math.round(rate * 1000000)), n = BigInt(Math.abs(cents)) * r;
  const out = (cents < 0 ? -1 : 1) * Number((n + 500000n) / 1000000n);
  if (!Number.isSafeInteger(out)) throw new Error('换算金额超出精确范围');
  return out;
}
function fromBaseCents(cents, rate) {
  if (!Number.isSafeInteger(cents)) throw new Error('换算金额须为安全整数分');
  if (rate === 1) return cents;
  if (!(rate > 0)) throw new Error('缺少汇率，不能折算原币');
  const r = BigInt(Math.round(rate * 1000000)), n = BigInt(Math.abs(cents)) * 1000000n;
  const out = (cents < 0 ? -1 : 1) * Number((n + r / 2n) / r);
  if (!Number.isSafeInteger(out)) throw new Error('换算金额超出精确范围');
  return out;
}
const toBase = (amount, rate) => toBaseCents(money.cents(Number(amount || 0).toFixed(6)), rate) / 100;
// 单价（4 位以上精度）折本位币：不在单价层面舍入到分，避免小单价累计误差
const unitToBase = (unitPrice, rate) => rate === 1 ? +unitPrice : Math.round(Number(unitPrice) * rate * 1e6) / 1e6;
function cleanMulti(raw, prev = {}, by = '') {
  if (raw === null || raw === false) return null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('多币种配置格式不正确');
  const b = String(raw.baseCurrency || prev.baseCurrency || 'KES').toUpperCase();
  if (!currencies[b]) throw new Error('本位币不支持');
  const now = new Date().toISOString();
  const prevRates = prev.baseCurrency === b ? (prev.fxRates || {}) : {};
  const fxRates = {};
  const input = raw.fxRates && typeof raw.fxRates === 'object' && !Array.isArray(raw.fxRates) ? raw.fxRates : null;
  if (!input && !Object.keys(prevRates).length) {
    for (const [c, r] of Object.entries(SEED_RATES[b] || {})) fxRates[c] = { rate: r, updatedAt: SEED_DATE, updatedBy: '系统参考值', source: 'seed' };
  } else Object.assign(fxRates, prevRates);
  for (const [c0, v] of Object.entries(input || {})) {
    const c = String(c0).toUpperCase();
    if (!currencies[c]) throw new Error(`不支持的币种：${c}`);
    if (c === b) continue;
    if (v === null || v === '') { delete fxRates[c]; continue; }
    const rate = cleanRate(typeof v === 'object' ? v.rate : v, `${c} 汇率（1 ${c} = ? ${b}）`);
    if (fxRates[c]?.rate !== rate) fxRates[c] = { rate, updatedAt: now, updatedBy: by || '管理员', source: 'manual' };
  }
  return { baseCurrency: b, fxRates };
}
function format(amount, code = 'CNY') {
  const c = currencies[code]; if (!c) throw new Error('不支持的币种');
  const n = Number(amount) || 0;
  return (n < 0 ? '-' : '') + c[1] + Math.abs(n).toLocaleString(c[2], {minimumFractionDigits:2,maximumFractionDigits:2});
}
module.exports = { currencies, clean, sales, kind, finance, convertCents, convert, unit, format,
  base, isMulti, reportBase, cleanRate, latestRate, docRate, docRateInfo, toBaseCents, fromBaseCents, toBase, unitToBase, cleanMulti, SEED_RATES, SEED_DATE };
