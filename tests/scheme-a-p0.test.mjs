import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { start } from './helpers/open-api.mjs';

const day = () => new Date().toLocaleDateString('en-CA');
const html = fs.readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');

test('P0: installment payment plans, salesperson required validation, byCurrency/overdue AR/AP, and product-dim GP', async t => {
  const h = await start();
  t.after(() => h.close());

  await h.ok('PUT', '/api/settings', {
    modules: ['inventory', 'products', 'sales', 'purchase', 'parties', 'finance', 'projects', 'reports'],
    docApprove: { in: false, out: false },
    orderApprove: { purchase: false, sales: false },
    baseCurrency: 'KES',
    fxRates: { USD: 129, CNY: 18 },
  });

  const cust = await h.ok('POST', '/api/customers', { name: 'Westlands Shop' });
  const prod = await h.ok('POST', '/api/products', { name: 'Inverter 3kW', unit: '台', cost: 20000, price: 35000, stock: 5 });

  // Salesperson explicitly blank should fail
  const badRes = await h.admin('POST', '/api/orders/sales', {
    partyId: cust.id, date: day(), handler: '',
    items: [{ productId: prod.id, qty: 1, price: 35000 }],
  });
  assert.equal(badRes.status, 400);

  // Create sales order with installment payment plans
  const so = await h.ok('POST', '/api/orders/sales', {
    partyId: cust.id, date: '2026-10-01', handler: 'Alice', currency: 'KES',
    items: [{ productId: prod.id, qty: 2, price: 35000 }],
    paymentPlans: [
      { dueDate: '2026-10-15', amount: 30000, note: '首付' },
      { dueDate: '2026-11-15', amount: 40000, note: '尾款' },
    ],
  });
  assert.equal(so.salesperson, 'Alice');
  assert.equal(so.paymentPlans.length, 2);

  // Over-allocated payment plan must be rejected (no over-deduction)
  const overRes = await h.admin('PUT', `/api/orders/sales/${so.id}/payment-plans`, {
    paymentPlans: [{ dueDate: '2026-12-30', amount: 80000, note: '超额' }],
  });
  assert.equal(overRes.status, 400);

  // Valid update via dedicated endpoint
  const upd = await h.ok('PUT', `/api/orders/sales/${so.id}/payment-plans`, {
    paymentPlans: [
      { dueDate: '2026-10-10', amount: 20000, note: '定金' },
      { dueDate: '2026-12-30', amount: 50000, note: '验收款' },
    ],
  });
  assert.equal(upd.paymentPlans.length, 2);
  assert.equal(upd.paymentPlans[0].amount, 20000);

  // Reconciliation byCurrency & overdue separately listed
  const rec = await h.ok('GET', '/api/reconciliation/summary?partyType=customer');
  assert.ok(Array.isArray(rec.byCurrency));
  assert.equal(rec.byCurrency[0].currency, 'KES');
  assert.ok(rec.total.overdue >= 70000);
  assert.ok(rec.byCurrency[0].overdue >= 70000);

  // Product-dimension GP
  const pd = await h.ok('GET', '/api/reports/profit-dimensions?dimension=product');
  assert.equal(pd.rows[0].label, 'Inverter 3kW');
  assert.equal(pd.rows[0].revenue, 70000);
  assert.equal(pd.rows[0].cogs, 40000);
  assert.equal(pd.rows[0].gp, 30000);
});

test('P0 UI markers present in index.html', () => {
  assert.ok(html.includes('id="ordPayPlanBox"'));
  assert.ok(html.includes('data-plan-edit'));
  assert.ok(html.includes('分币种余额'));
});
