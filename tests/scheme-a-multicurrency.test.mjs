import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { start } from './helpers/open-api.mjs';
import { installCurrencyUI } from './helpers/currency-ui.mjs';

const require = createRequire(import.meta.url);
const fx = require('../src/currency.js');
const html = fs.readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
const day = () => new Date().toLocaleDateString('en-CA');
const uid = () => crypto.randomUUID();
const extract = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return html.slice(i, j); };

function makeUi(st = {}) {
  const c = vm.createContext({
    db: { settings: structuredClone(st), sales: [], purchases: [], salesReturns: [], purchaseReturns: [], finance: [], partyPayments: [], products: [], customers: [], suppliers: [], accounts: [], acctTransfers: [], stockDocs: [] },
    sum: (a, f) => a.reduce((n, x) => n + (f(x) || 0), 0),
    byId: (a, id) => (a || []).find(x => x.id === id),
    rateOf: () => 1,
  });
  installCurrencyUI(c);
  vm.runInContext(extract('const itemsTotal =', 'const monthKey ='), c);
  return c;
}

test('Scheme A cleanMulti defaults to KES with USD=129 and CNY=18 + updatedAt metadata', () => {
  const cfg = fx.cleanMulti({}, {}, '管理员');
  assert.equal(cfg.baseCurrency, 'KES');
  assert.equal(cfg.fxRates.USD.rate, 129);
  assert.equal(cfg.fxRates.CNY.rate, 18);
  assert.ok(cfg.fxRates.USD.updatedAt);
  assert.ok(cfg.fxRates.CNY.updatedAt);

  const updated = fx.cleanMulti({ baseCurrency: 'KES', fxRates: { USD: '130.5', CNY: 18 } }, cfg, '财务A');
  assert.equal(updated.fxRates.USD.rate, 130.5);
  assert.equal(updated.fxRates.USD.updatedBy, '财务A');
  assert.equal(updated.fxRates.USD.source, 'manual');
  assert.equal(updated.fxRates.CNY.rate, 18);
  assert.equal(updated.fxRates.CNY.updatedAt, cfg.fxRates.CNY.updatedAt);

  const cleared = fx.cleanMulti({ baseCurrency: 'KES', fxRates: { USD: '' } }, updated, '财务A');
  assert.equal(cleared.fxRates.USD, undefined);
  for (const bad of [0, -5, '1.1234567', '1000001', 'abc', 'NaN', 'Infinity']) {
    assert.throws(() => fx.cleanMulti({ baseCurrency: 'KES', fxRates: { USD: bad } }));
  }
});

test('Acceptance 1: CNY purchase (100@18) + USD purchase (10@129) + KES purchase => exact KES weighted average & FIFO cost layers without currency mixing', async t => {
  for (const costMethod of ['avg', 'fifo']) {
    const h = await start();
    t.after(() => h.close());

    await h.ok('PUT', '/api/settings', {
      modules: ['inventory', 'products', 'sales', 'purchase', 'parties', 'finance'],
      docApprove: { in: false, out: false },
      orderApprove: { purchase: false, sales: false },
      costMethod,
      baseCurrency: 'KES',
      fxRates: { USD: 129, CNY: 18 },
    });

    const st = (await h.ok('GET', '/api/data')).settings;
    assert.equal(st.baseCurrency, 'KES');
    assert.equal(st.fxRates.USD.rate, 129);
    assert.equal(st.fxRates.CNY.rate, 18);
    assert.ok(st.fxRates.USD.updatedAt);

    const supCn = await h.ok('POST', '/api/suppliers', { name: '广州供应商' });
    const supUs = await h.ok('POST', '/api/suppliers', { name: 'Dubai USD Supplier' });
    const supKe = await h.ok('POST', '/api/suppliers', { name: 'Nairobi Local Supplier' });
    const prod = await h.ok('POST', '/api/products', { name: `混币商品-${costMethod}`, unit: '台', stock: 0, cost: 0, price: 2500 });

    // 1) CNY purchase: qty 2, unit price 100 CNY @ rate 18 => 1800 KES/unit (total 3600 KES)
    const poCny = await h.ok('POST', '/api/orders/purchase', {
      partyId: supCn.id, date: day(), currency: 'CNY', fxRate: 18,
      items: [{ productId: prod.id, qty: 2, price: 100 }],
    });
    assert.equal(poCny.currency, 'CNY');
    assert.equal(poCny.fxRate, 18);
    await h.ok('POST', `/api/orders/purchase/${poCny.id}/inbound`, { wh: 'w1' });

    let pNow = (await h.ok('GET', '/api/data')).data.products.find(x => x.id === prod.id);
    assert.equal(pNow.stock, 2);
    assert.equal(pNow.cost, 1800);

    // 2) USD purchase: qty 3, unit price 10 USD @ rate 129 => 1290 KES/unit (total 3870 KES)
    const poUsd = await h.ok('POST', '/api/orders/purchase', {
      partyId: supUs.id, date: day(), currency: 'USD', fxRate: 129,
      items: [{ productId: prod.id, qty: 3, price: 10 }],
    });
    assert.equal(poUsd.currency, 'USD');
    assert.equal(poUsd.fxRate, 129);
    await h.ok('POST', `/api/orders/purchase/${poUsd.id}/inbound`, { wh: 'w1' });

    // 3) KES purchase with landedCost (freight): qty 5, unit price 1400 KES + landedCost 530 KES => 1506 KES/unit (total 7530 KES)
    const poKes = await h.ok('POST', '/api/orders/purchase', {
      partyId: supKe.id, date: day(), currency: 'KES',
      landedCost: 530, landedMethod: 'qty',
      items: [{ productId: prod.id, qty: 5, price: 1400 }],
    });
    assert.equal(poKes.currency, 'KES');
    assert.equal(poKes.fxRate, 1);
    await h.ok('POST', `/api/orders/purchase/${poKes.id}/inbound`, { wh: 'w1' });

    // Total stock = 2 + 3 + 5 = 10; Total KES value = 3600 + 3870 + 7530 = 15000 => weighted avg = 1500 KES/unit!
    const dAfter = (await h.ok('GET', '/api/data')).data;
    pNow = dAfter.products.find(x => x.id === prod.id);
    assert.equal(pNow.stock, 10);
    assert.equal(Math.round(pNow.cost * 100) / 100, 1500, `costMethod=${costMethod} expected 1500 KES/unit, got ${pNow.cost}`);

    // Cross-currency landed cost on USD PO (e.g. USD goods + KES customs/local freight)
    const poUsdLanded = await h.ok('POST', '/api/orders/purchase', {
      partyId: supUs.id, date: day(), currency: 'USD', fxRate: 130,
      landedCost: 260, landedCurrency: 'KES', landedMethod: 'qty',
      items: [{ productId: prod.id, qty: 2, price: 10 }],
    });
    // 2 * 10 USD = 20 USD (@130 = 2600 KES) + 260 KES freight (= 2 USD) => total 2860 KES => 1430 KES/unit
    await h.ok('POST', `/api/orders/purchase/${poUsdLanded.id}/inbound`, { wh: 'w1' });
    const dAfter2 = (await h.ok('GET', '/api/data')).data;
    const doc4 = dAfter2.stockDocs.find(d => d.srcOrderId === poUsdLanded.id);
    assert.equal(Math.round(doc4.items[0].price * 100) / 100, 1430);
  }
});

test('Acceptance 2 & 3: Three-currency sales gross profit in KES + original-currency AR/AP settlement & FX gain/loss + GL vouchers', async t => {
  const h = await start();
  t.after(() => h.close());

  await h.ok('PUT', '/api/settings', {
    modules: ['inventory', 'products', 'sales', 'purchase', 'parties', 'finance', 'projects'],
    docApprove: { in: false, out: false },
    orderApprove: { purchase: false, sales: false },
    baseCurrency: 'KES',
    fxRates: { USD: 129, CNY: 18 },
  });

  const mpesa = await h.ok('POST', '/api/accounts', { name: 'M-Pesa Till', kind: 'M-Pesa', opening: 0 });
  const usdBank = await h.ok('POST', '/api/accounts', { name: 'Equity Bank', kind: '银行转账', opening: 0 });
  const supUs = await h.ok('POST', '/api/suppliers', { name: 'USD Vendor' });
  const cust = await h.ok('POST', '/api/customers', { name: 'East Africa Client' });
  const prod = await h.ok('POST', '/api/products', { name: 'Solar Battery', unit: '块', stock: 0, cost: 0, price: 2500 });

  // Inbound 10 units @ 10 USD (fxRate 129) => unit cost = 1290 KES, AP = 100 USD
  const po = await h.ok('POST', '/api/orders/purchase', {
    partyId: supUs.id, date: day(), currency: 'USD', fxRate: 129,
    items: [{ productId: prod.id, qty: 10, price: 10 }],
  });
  await h.ok('POST', `/api/orders/purchase/${po.id}/inbound`, { wh: 'w1' });

  // Pay 60 USD when USD rises to 132 => cash outflow = 60 * 132 = 7920 KES; book AP was 60 * 129 = 7740 KES => FX loss = -180 KES (-18000 cents)
  const pay1 = await h.ok('POST', `/api/orders/purchase/${po.id}/pay`, {
    amount: 60, fxRate: 132, account: usdBank.id, payKey: uid(),
  });
  assert.equal(pay1.paid, 60); // Original currency USD preserved!

  // Pay remaining 40 USD when USD drops to 125 => cash outflow = 40 * 125 = 5000 KES; book AP was 40 * 129 = 5160 KES => FX gain = +160 KES (+16000 cents)
  const pay2 = await h.ok('POST', `/api/orders/purchase/${po.id}/pay`, {
    amount: 40, fxRate: 125, account: usdBank.id, payKey: uid(),
  });
  assert.equal(pay2.paid, 100);

  // Reject currency mismatch on order payment
  const po2 = await h.ok('POST', '/api/orders/purchase', {
    partyId: supUs.id, date: day(), currency: 'USD', fxRate: 129,
    items: [{ productId: prod.id, qty: 1, price: 10 }],
  });
  assert.equal((await h.admin('POST', `/api/orders/purchase/${po2.id}/pay`, { amount: 10, currency: 'CNY', fxRate: 18, account: usdBank.id })).status, 400);

  // Three-currency sales (each 2 units, cost = 2 * 1290 = 2580 KES per order):
  // Sale 1: KES 2 @ 2000 = 4000 KES => GP = 4000 - 2580 = 1420 KES
  const soKes = await h.ok('POST', '/api/orders/sales', {
    partyId: cust.id, date: day(), currency: 'KES',
    items: [{ productId: prod.id, qty: 2, price: 2000 }],
  });
  await h.ok('POST', `/api/orders/sales/${soKes.id}/ship`, { wh: 'w1' });
  await h.ok('POST', `/api/orders/sales/${soKes.id}/pay`, { amount: 4000, account: mpesa.id, payKey: uid() });

  // Sale 2: USD 2 @ 20 USD (fxRate 130) = 40 USD (5200 KES) => GP = 5200 - 2580 = 2620 KES
  const soUsd = await h.ok('POST', '/api/orders/sales', {
    partyId: cust.id, date: day(), currency: 'USD', fxRate: 130,
    items: [{ productId: prod.id, qty: 2, price: 20 }],
  });
  await h.ok('POST', `/api/orders/sales/${soUsd.id}/ship`, { wh: 'w1' });
  // Collect 40 USD at fxRate 135 => cash inflow = 5400 KES vs book 5200 KES => FX gain = +200 KES (+20000 cents)
  await h.ok('POST', `/api/orders/sales/${soUsd.id}/pay`, { amount: 40, fxRate: 135, account: usdBank.id, payKey: uid() });

  // Sale 3: CNY 2 @ 100 CNY (fxRate 18.5) = 200 CNY (3700 KES) => GP = 3700 - 2580 = 1120 KES
  const soCny = await h.ok('POST', '/api/orders/sales', {
    partyId: cust.id, date: day(), currency: 'CNY', fxRate: 18.5,
    items: [{ productId: prod.id, qty: 2, price: 100 }],
  });
  await h.ok('POST', `/api/orders/sales/${soCny.id}/ship`, { wh: 'w1' });

  const full = await h.ok('GET', '/api/data');
  const d = full.data;
  const finPo = d.finance.filter(f => f.ref === po.no);
  assert.equal(finPo.length, 2);
  const lossFlow = finPo.find(f => f.amount === 60);
  const gainFlow = finPo.find(f => f.amount === 40);
  assert.equal(lossFlow.currency, 'USD');
  assert.equal(lossFlow.fxBookRate, 129);
  assert.equal(lossFlow.fxRate, 132);
  assert.equal(lossFlow.fxDiffCents, -18000);
  assert.equal(gainFlow.fxDiffCents, 16000);

  const finSoUsd = d.finance.find(f => f.ref === soUsd.no);
  assert.equal(finSoUsd.fxDiffCents, 20000);

  // Verify UI calculations in VM with real data
  const ui = makeUi(full.settings);
  ui.db = { ...ui.db, ...d, settings: full.settings };
  const sKes = d.sales.find(x => x.id === soKes.id);
  const sUsd = d.sales.find(x => x.id === soUsd.id);
  const sCny = d.sales.find(x => x.id === soCny.id);
  ui.sKes = sKes; ui.sUsd = sUsd; ui.sCny = sCny;
  assert.equal(vm.runInContext('orderGpBase(sKes)', ui), 1420);
  assert.equal(vm.runInContext('orderGpBase(sUsd)', ui), 2620);
  assert.equal(vm.runInContext('orderGpBase(sCny)', ui), 1120);

  // Monthly operating stats aggregates all 3 sales in KES:
  // Total sales = 4000 + 5200 + 3700 = 12900 KES; Total cost = 2580 * 3 = 7740 KES; Total GP = 5160 KES; Unpaid = 200 CNY @ 18.5 = 3700 KES
  vm.runInContext(extract('function monthlyOperatingStats(', 'function pageDailyReport()'), ui);
  ui.soList = [sKes, sUsd, sCny];
  const mStats = vm.runInContext('monthlyOperatingStats(soList, [], [], [])', ui);
  assert.equal(mStats.sales, 12900);
  assert.equal(mStats.cost, 7740);
  assert.equal(mStats.gp, 5160);
  assert.equal(mStats.unpaid, 3700);

  // GL Accounting book in KES generates balanced vouchers including FX gain/loss!
  const write = (url, b = {}) => h.ok('POST', url, { ...b, idempotencyKey: uid() });
  const book = await write('/api/accounting/books', { code: 'kes_main', name: 'KES总账', independentReview: false, legacyPolicy: 'grossAsNet' });
  assert.equal(book.currency, 'KES');
  await write(`/api/accounting/books/${book.id}/periods`, { start: day(), end: day() });
  const gen = await write(`/api/accounting/books/${book.id}/generate`);
  assert.deepEqual(gen.errors, []);
  const vouchers = await h.ok('GET', `/api/accounting/books/${book.id}/vouchers`);
  const pay1Voucher = vouchers.find(v => v.sourceKey === 'finance:' + lossFlow.id);
  assert.ok(pay1Voucher, 'Payment voucher with FX loss should be generated');
  const drSum = pay1Voucher.lines.reduce((s, l) => s + l.debitCents, 0);
  const crSum = pay1Voucher.lines.reduce((s, l) => s + l.creditCents, 0);
  assert.equal(drSum, crSum);
  assert.equal(pay1Voucher.lines.find(l => l.subjectCode === '2202').debitCents, 774000); // AP derecognized at book rate 129
  assert.equal(pay1Voucher.lines.find(l => l.subjectCode === '6602').debitCents, 18000);  // FX loss 180 KES
  assert.equal(pay1Voucher.lines.find(l => l.subjectCode === '1002').creditCents, 792000); // Bank paid at 132
});

test('Acceptance 4: Legacy CNY ledger backward compatibility (no baseCurrency opens cleanly, CNY formatting & calculations intact)', async t => {
  const h = await start();
  t.after(() => h.close());

  await h.ok('PUT', '/api/settings', {
    modules: ['inventory', 'products', 'sales', 'purchase', 'parties', 'finance'],
    docApprove: { in: false, out: false },
    orderApprove: { purchase: false, sales: false },
    baseCurrency: false,
  });

  const init = await h.ok('GET', '/api/data');
  assert.equal(init.settings.baseCurrency, undefined);
  assert.equal(init.settings.currency, undefined);

  const sup = await h.ok('POST', '/api/suppliers', { name: '老账套供应商' });
  const cust = await h.ok('POST', '/api/customers', { name: '老账套客户' });
  const p = await h.ok('POST', '/api/products', { name: '老商品', unit: '个', stock: 10, cost: 50, price: 80 });

  const po = await h.ok('POST', '/api/orders/purchase', { partyId: sup.id, date: day(), items: [{ productId: p.id, qty: 10, price: 60 }] });
  assert.equal(po.currency, undefined);
  await h.ok('POST', `/api/orders/purchase/${po.id}/inbound`, { wh: 'w1' });

  const so = await h.ok('POST', '/api/orders/sales', { partyId: cust.id, date: day(), items: [{ productId: p.id, qty: 5, price: 100 }] });
  assert.equal(so.currency, undefined);
  await h.ok('POST', `/api/orders/sales/${so.id}/ship`, { wh: 'w1' });
  await h.ok('POST', `/api/orders/sales/${so.id}/pay`, { amount: 500, payKey: uid() });

  const after = await h.ok('GET', '/api/data');
  const prod = after.data.products.find(x => x.id === p.id);
  assert.equal(prod.stock, 15);
  assert.equal(prod.cost, 55); // (10*50 + 10*60)/20 = 55 CNY

  const ui = makeUi(after.settings);
  assert.equal(vm.runInContext('isMultiCurrency()', ui), false);
  assert.equal(vm.runInContext('baseCurrency()', ui), 'CNY');
  assert.equal(vm.runInContext('money(1234.5)', ui), '¥1,234.50');
});
