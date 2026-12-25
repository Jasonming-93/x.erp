import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helpers/open-api.mjs';

const day = () => new Date().toLocaleDateString('en-CA');
const month = () => day().slice(0, 7);

test('Mobile2: amortization (idempotent + cancel), finance approval flow, assembly/disassembly/cost-adjust & net-worth', async (t) => {
  const h = await start();
  t.after(() => h.close());

  await h.ok('PUT', '/api/settings', {
    modules: ['inventory', 'products', 'sales', 'purchase', 'parties', 'finance', 'contracts'],
    baseCurrency: 'KES',
    fxRates: { USD: 129, CNY: 18 },
  });

  // 1. Amortization: 1000 over 3 months (333.33, 333.33, 333.34), idempotent key & cancel future
  const am1 = await h.ok('POST', '/api/amortizations', { title: 'Annual Insurance', amount: 1000, months: 3, startMonth: month(), idempotencyKey: 'am-test-001' });
  assert.equal(am1.schedule.length, 3);
  assert.equal(am1.schedule[0].amount + am1.schedule[1].amount + am1.schedule[2].amount, 1000);
  const amDup = await h.ok('POST', '/api/amortizations', { title: 'Annual Insurance', amount: 1000, months: 3, startMonth: month(), idempotencyKey: 'am-test-001' });
  assert.equal(amDup.id, am1.id);
  const amCancel = await h.ok('POST', `/api/amortizations/${am1.id}/cancel`, { fromMonth: month() });
  assert.equal(amCancel.cancelledCount, 2);

  // 2. Finance Approval Flow: pending -> reject requires reason -> approve -> reject blocked -> admin withdraw -> pending
  const bank = await h.ok('POST', '/api/accounts', { name: 'Equity KES', kind: '银行转账', opening: 50000 });
  const fin = await h.ok('POST', '/api/finance', { date: day(), type: 'expense', category: 'Office', amount: 1200, account: bank.id });
  await assert.rejects(() => h.ok('POST', `/api/finance/${fin.id}/approval`, { action: 'reject' }), /驳回原因/);
  const ap1 = await h.ok('POST', `/api/finance/${fin.id}/approval`, { action: 'approve' });
  assert.equal(ap1.approvalStatus, 'approved');
  await assert.rejects(() => h.ok('POST', `/api/finance/${fin.id}/approval`, { action: 'reject', reason: 'late' }), /撤回/);
  const wd = await h.ok('POST', `/api/finance/${fin.id}/approval`, { action: 'withdraw' });
  assert.equal(wd.approvalStatus, 'pending');

  // 3. Minimal Assembly / Disassembly / Cost Adjust
  const part = await h.ok('POST', '/api/products', { name: 'Battery Cell', unit: 'pcs', cost: 200, price: 300, stock: 20 });
  const pack = await h.ok('POST', '/api/products', { name: 'Battery Pack', unit: 'pcs', cost: 800, price: 1500, stock: 0 });
  const asm = await h.ok('POST', '/api/inventory/assembly', { mode: 'assemble', finishedProductId: pack.id, qty: 2, parts: [{ productId: part.id, qty: 8 }] });
  assert.equal(asm.mode, 'assemble');
  await h.ok('POST', '/api/inventory/assembly', { mode: 'disassemble', finishedProductId: pack.id, qty: 1, parts: [{ productId: part.id, qty: 4 }] });
  const ca = await h.ok('POST', '/api/inventory/cost-adjust', { productId: pack.id, newCost: 950 });
  assert.equal(ca.oldCost, 800);
  assert.equal(ca.newCost, 950);

  // 4. Net worth snapshot
  const nw = await h.ok('GET', '/api/accounts/net-worth');
  assert.equal(nw.baseCurrency, 'KES');
  assert.equal(typeof nw.netWorth, 'number');
  assert.ok(nw.assetsTotal >= nw.cashTotal);
});
