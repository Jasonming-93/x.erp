import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const html = fs.readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
const fnStart = html.indexOf('function amountInWordsEn(');
const fnEnd = html.indexOf('function openEnPrintPreview(');
assert.ok(fnStart > 0 && fnEnd > fnStart, 'English print helpers should exist in index.html');
const code = html.slice(fnStart, fnEnd);

function makeCtx(settings = {}, finance = []) {
  const ctx = {
    db: {
      settings,
      customers: [{ id: 'c1', name: 'Nairobi Mart', phone: '+254700111222', address: 'Westlands, Nairobi' }],
      suppliers: [{ id: 's1', name: 'Shenzhen Co', phone: '+8613800138000', address: 'Shenzhen' }],
      products: [{ id: 'p1', name: 'Solar Lamp', spec: '12V', unit: 'pcs' }],
      finance,
    },
    ORD: {
      sales: { party: 'customers', partyKey: 'customerId', paidKey: 'received' },
      purchase: { party: 'suppliers', partyKey: 'supplierId', paidKey: 'paid' },
    },
    partyById: (col, id) => ctx.db[col].find(x => x.id === id),
    prodOf: id => ctx.db.products.find(x => x.id === id),
    lineQty: i => i.qty,
    lineUnit: (i, p) => i.unit || p.unit || 'pcs',
    orderTotal: o => o.items.reduce((a, b) => a + b.qty * b.price, 0),
    currencyFor: (k, o) => o.currency || 'KES',
    acctName: f => f.account || f.method || '',
    esc: s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    money: (n, c = 'KES') => {
      const sym = c === 'USD' ? 'US$' : c === 'CNY' ? '¥' : 'KSh';
      return `${sym}${Number(n || 0).toFixed(2)}`;
    },
  };
  vm.createContext(ctx);
  vm.runInContext(code, ctx);
  return ctx;
}

test('amountInWordsEn formats whole amounts and cents accurately', () => {
  const ctx = makeCtx();
  assert.equal(ctx.amountInWordsEn(1234.56, 'KES'), 'Kenyan Shillings One Thousand Two Hundred Thirty-Four and Cents Fifty-Six Only');
  assert.equal(ctx.amountInWordsEn(100, 'USD'), 'US Dollars One Hundred Only');
  assert.equal(ctx.amountInWordsEn(0.75, 'CNY'), 'Chinese Yuan Zero and Fen Seventy-Five Only');
});

test('Invoice, Delivery Note and Receipt render required fields and dynamic currency', () => {
  const ctx = makeCtx(
    { company: 'Kenya Trade Ltd', kraPin: 'P051234567A', vatNo: 'VAT-8899', mpesaTill: '556677', mpesaPaybill: '' },
    [{ ref: 'SO-001', method: 'M-Pesa' }]
  );
  const o = { id: 'o1', no: 'SO-001', date: '2026-12-25', customerId: 'c1', currency: 'KES', received: 500, items: [{ productId: 'p1', qty: 2, price: 617.28 }] };

  const inv = ctx.enDocHtml('invoice', 'sales', o);
  assert.ok(inv.includes('INVOICE'));
  assert.ok(inv.includes('P051234567A'));
  assert.ok(inv.includes('VAT-8899'));
  assert.ok(inv.includes('556677'));
  assert.ok(!inv.includes('M-Pesa Paybill:'), 'empty paybill should not render blank row');
  assert.ok(inv.includes('KSh1234.56'));
  assert.ok(inv.includes('One Thousand Two Hundred Thirty-Four and Cents Fifty-Six Only'));

  // Delivery Note hides price/amount columns
  const dn = ctx.enDocHtml('delivery', 'sales', o);
  assert.ok(dn.includes('DELIVERY NOTE'));
  assert.ok(!dn.includes('Unit Price'));
  assert.ok(!dn.includes('KSh617.28'));
  assert.ok(dn.includes('Received by'));

  // Receipt shows payment method (M-Pesa) and received amount
  const rc = ctx.enDocHtml('receipt', 'sales', o);
  assert.ok(rc.includes('OFFICIAL RECEIPT'));
  assert.ok(rc.includes('M-Pesa'));
  assert.ok(rc.includes('KSh500.00'));

  // Receipt with paid=0 MUST show actual KSh0.00 received and full balance (not paid || total)
  const rcZero = ctx.enDocHtml('receipt', 'sales', { ...o, received: 0 });
  assert.ok(rcZero.includes('Amount Received: <b>KSh0.00</b>'));
  assert.ok(rcZero.includes('Balance: <b>KSh1234.56</b>'));
  assert.ok(rcZero.includes('Kenyan Shillings Zero Only'));

  // USD & CNY currency symbol switching
  const usdInv = ctx.enDocHtml('invoice', 'sales', { ...o, currency: 'USD' });
  assert.ok(usdInv.includes('US$1234.56'));
  const cnyInv = ctx.enDocHtml('invoice', 'sales', { ...o, currency: 'CNY' });
  assert.ok(cnyInv.includes('¥1234.56'));
});
