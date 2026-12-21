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

test('KES and USD currency registry and backend/frontend formatting agree', () => {
  assert.deepEqual(fx.currencies.KES, ['肯尼亚先令', 'KSh', 'en-KE']);
  assert.deepEqual(fx.currencies.USD, ['美元', 'US$', 'en-US']);
  assert.equal(fx.format(1234.56, 'KES'), 'KSh1,234.56');
  assert.equal(fx.format(-1234.56, 'KES'), '-KSh1,234.56');
  assert.equal(fx.format(0, 'KES'), 'KSh0.00');

  const ctx = vm.createContext({ db: { settings: { currency: { purchase: 'CNY', sales: 'KES', rate: 18 } } } });
  installCurrencyUI(ctx);
  for (const code of ['KES', 'USD']) {
    for (const n of [0, 1234.56, -1234.56]) {
      assert.equal(vm.runInContext(`money(${n}, '${code}')`, ctx), fx.format(n, code));
    }
  }
  assert.equal(vm.runInContext(`convertCurrency(100, 'CNY', 'KES')`, ctx), 1800);
  assert.equal(vm.runInContext(`convertCurrency(1800, 'KES', 'CNY')`, ctx), 100);
});

test('frontend METHODS includes Kenya payment methods alongside existing methods', () => {
  const m = html.match(/const METHODS = (\[[^\]]+\]);/);
  assert.ok(m, 'METHODS array should exist in index.html');
  const methods = vm.runInNewContext(m[1]);
  for (const expected of ['银行转账', '现金', 'M-Pesa', 'Airtel Money', 'PesaLink', 'Cheque', 'Card']) {
    assert.ok(methods.includes(expected), `METHODS should include ${expected}`);
  }
  assert.ok(!methods.includes('GCash'), 'METHODS should not include GCash');
});

test('real server: KES sales + CNY purchase + Kenya payment methods (M-Pesa, Airtel Money, PesaLink, Cheque, Card)', async (t) => {
  const h = await start();
  t.after(() => h.close());

  await h.ok('PUT', '/api/settings', {
    modules: ['inventory', 'products', 'sales', 'purchase', 'parties', 'finance'],
    docApprove: { in: false, out: false },
    currency: { purchase: 'CNY', sales: 'KES', rate: 18 },
  });

  const d0 = (await h.ok('GET', '/api/data')).data;
  assert.equal(d0.accounts.some(a => a.kind === 'GCash'), false, 'KES ledger should not auto-seed GCash');

  // Create accounts for all 5 Kenya payment methods (including lowercase normalization)
  const mpesa = await h.ok('POST', '/api/accounts', { name: 'Safaricom M-Pesa', kind: 'm-pesa', no: '0712345678', opening: 0 });
  assert.equal(mpesa.kind, 'M-Pesa');
  const airtel = await h.ok('POST', '/api/accounts', { name: 'Airtel Money Till', kind: 'Airtel Money', opening: 0 });
  assert.equal(airtel.kind, 'Airtel Money');
  const pesalink = await h.ok('POST', '/api/accounts', { name: 'Equity PesaLink', kind: 'PesaLink', opening: 0 });
  assert.equal(pesalink.kind, 'PesaLink');
  const cheque = await h.ok('POST', '/api/accounts', { name: 'KCB Cheque', kind: 'Cheque', opening: 0 });
  assert.equal(cheque.kind, 'Cheque');
  const card = await h.ok('POST', '/api/accounts', { name: 'POS Card', kind: 'Card', opening: 0 });
  assert.equal(card.kind, 'Card');

  const sup = await h.ok('POST', '/api/suppliers', { name: '深圳供应商' });
  const cust = await h.ok('POST', '/api/customers', { name: 'Nairobi Hardware Ltd' });
  const prod = await h.ok('POST', '/api/products', { name: 'Solar Inverter', unit: '台', stock: 0, cost: 100, price: 2700 });

  // CNY purchase + inbound
  const po = await h.ok('POST', '/api/orders/purchase', {
    partyId: sup.id,
    date: day(),
    items: [{ productId: prod.id, qty: 4, price: 100 }],
  });
  assert.equal(po.currency, 'CNY');
  await h.ok('POST', `/api/orders/purchase/${po.id}/approve`, {});
  await h.ok('POST', `/api/orders/purchase/${po.id}/inbound`, { wh: 'w1' });
  await h.ok('POST', `/api/orders/purchase/${po.id}/pay`, { amount: 400, account: pesalink.id, payKey: uid() });

  // KES sales with M-Pesa deposit + ship + Airtel Money final payment
  const so = await h.ok('POST', '/api/orders/sales', {
    partyId: cust.id,
    date: day(),
    deposit: 1800,
    depositAccount: mpesa.id,
    items: [{ productId: prod.id, qty: 2, price: 2700 }],
  });
  assert.equal(so.currency, 'KES');
  await h.ok('POST', `/api/orders/sales/${so.id}/ship`, { wh: 'w1' });
  await h.ok('POST', `/api/orders/sales/${so.id}/pay`, { amount: 3600, account: airtel.id, payKey: uid() });

  // Verify finance flows & converted CNY balances
  const d1 = (await h.ok('GET', '/api/data')).data;
  const finFlows = d1.finance.filter(f => f.ref === so.no);
  assert.equal(finFlows.length, 2);
  assert.ok(finFlows.every(f => f.currency === 'KES'));
  assert.ok(finFlows.some(f => f.method === 'M-Pesa' && f.amount === 1800));
  assert.ok(finFlows.some(f => f.method === 'Airtel Money' && f.amount === 3600));

  const balances = await h.ok('GET', '/api/accounts/balances');
  // 1800 KES / 18 = 100 CNY; 3600 KES / 18 = 200 CNY; -400 CNY purchase payment
  assert.equal(balances[mpesa.id], 100);
  assert.equal(balances[airtel.id], 200);
  assert.equal(balances[pesalink.id], -400);

  // Inventory stock & CNY cost preserved
  const pAfter = d1.products.find(x => x.id === prod.id);
  assert.equal(pAfter.stock, 2);
  assert.equal(pAfter.cost, 100);
});

test('real server: USD sales flow with PesaLink payment confirms USD support', async (t) => {
  const h = await start();
  t.after(() => h.close());

  await h.ok('PUT', '/api/settings', {
    modules: ['inventory', 'products', 'sales', 'purchase', 'parties', 'finance'],
    docApprove: { in: false, out: false },
    currency: { purchase: 'CNY', sales: 'USD', rate: 0.14 },
  });

  const pesalink = await h.ok('POST', '/api/accounts', { name: 'USD PesaLink', kind: 'PesaLink', opening: 0 });
  const cust = await h.ok('POST', '/api/customers', { name: 'Mombasa Importer' });
  const prod = await h.ok('POST', '/api/products', { name: 'Generator', unit: '台', stock: 5, cost: 1000, price: 280 });

  const so = await h.ok('POST', '/api/orders/sales', {
    partyId: cust.id,
    date: day(),
    items: [{ productId: prod.id, qty: 1, price: 280 }],
  });
  assert.equal(so.currency, 'USD');
  await h.ok('POST', `/api/orders/sales/${so.id}/pay`, { amount: 280, account: pesalink.id, payKey: uid() });

  const balances = await h.ok('GET', '/api/accounts/balances');
  // 280 USD / 0.14 = 2000 CNY
  assert.equal(balances[pesalink.id], 2000);
});
