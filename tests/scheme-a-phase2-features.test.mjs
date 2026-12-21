import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { start } from './helpers/open-api.mjs';

const day = () => new Date().toLocaleDateString('en-CA');
const html = fs.readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');

test('Phase 2: dashboard overview, project budget & P&L, reconciliation 4-metrics & profit dimensions', async t => {
  const h = await start();
  t.after(() => h.close());

  await h.ok('PUT', '/api/settings', {
    modules: ['inventory', 'products', 'sales', 'purchase', 'parties', 'finance', 'projects', 'reports'],
    docApprove: { in: false, out: false },
    orderApprove: { purchase: false, sales: false },
    baseCurrency: 'KES',
    fxRates: { USD: 129, CNY: 18 },
  });

  // Create customer, supplier, account, product, project with budget
  const cust = await h.ok('POST', '/api/customers', { name: 'Nairobi Mart', contact: 'John', phone: '0700000001' });
  const sup = await h.ok('POST', '/api/suppliers', { name: 'Shenzhen Co', contact: 'Li', phone: '13800000001' });
  const acct = await h.ok('POST', '/api/accounts', { name: 'M-Pesa Till', kind: 'M-Pesa', opening: 50000 });
  const prod = await h.ok('POST', '/api/products', { name: 'Solar Lamp', unit: '个', cost: 1000, price: 2000, stock: 10, safety: 15 });
  const prj = await h.ok('POST', '/api/projects', { name: 'Kilimani Solar', budgetAmount: 15000, status: '执行中', idempotencyKey: 'prj-phase2-001' });

  // Purchase 5 @ 10 USD (rate 129 = 1290 KES each -> 6450 KES)
  const po = await h.ok('POST', '/api/orders/purchase', {
    partyId: sup.id, date: day(), currency: 'USD', fxRate: 129, projectId: prj.id,
    items: [{ productId: prod.id, qty: 5, price: 10 }],
  });
  await h.ok('POST', `/api/orders/purchase/${po.id}/inbound`, { wh: 'w1', date: day() });

  // Sales 4 @ 2500 KES (total 10000 KES), collect 6000 KES
  const so = await h.ok('POST', '/api/orders/sales', {
    partyId: cust.id, date: day(), currency: 'KES', projectId: prj.id,
    items: [{ productId: prod.id, qty: 4, price: 2500 }],
  });
  await h.ok('POST', `/api/orders/sales/${so.id}/ship`, { wh: 'w1', date: day() });
  await h.ok('POST', `/api/orders/sales/${so.id}/pay`, { amount: 6000, account: acct.id, date: day() });

  // Direct operating expense tagged to project (1000 KES)
  const fin = await h.ok('POST', '/api/finance', {
    type: 'expense', category: '运费', amount: 1000, currency: 'KES',
    account: acct.id, date: day(), projectId: prj.id, note: 'Site delivery',
  });
  assert.equal(fin.projectId, prj.id);
  assert.equal(fin.project, prj.name);

  // 1. Dashboard overview API
  const dash = await h.ok('GET', '/api/dashboard/overview?period=month');
  assert.equal(dash.baseCurrency, 'KES');
  assert.equal(dash.brief.salesAmount, 10000);
  assert.equal(dash.brief.salesCount, 1);
  assert.equal(dash.brief.purchaseAmount, 6450);
  assert.equal(dash.brief.receiptAmount, 6000);
  assert.equal(dash.brief.paymentAmount, 1000);
  assert.equal(dash.arAp.receivableTotal, 4000);
  assert.equal(dash.arAp.payableTotal, 6450);
  assert.equal(dash.arAp.collectionRatePct, 60);
  assert.ok(dash.accounts.some(a => a.id === acct.id && a.balance === 55000));
  assert.ok(dash.profit.accrual.gp > 0);
  assert.ok(dash.profit.cash.collectedSales === 6000);
  assert.ok(dash.profit.cash.gp < dash.profit.accrual.gp);
  assert.equal(dash.months.length, 6);
  assert.equal(dash.inventory.lowStockCount, 1);

  // 2. Project P&L API
  const pnl = await h.ok('GET', '/api/projects/pnl');
  assert.equal(pnl.baseCurrency, 'KES');
  const pr = pnl.rows.find(r => r.id === prj.id);
  assert.ok(pr);
  assert.equal(pr.budgetAmount, 15000);
  assert.equal(pr.receivable, 10000);
  assert.equal(pr.received, 6000);
  assert.equal(pr.unpaid, 4000);
  assert.equal(pr.expense, 1000);
  assert.equal(pr.collectionRatePct, 60);
  assert.equal(pr.profit, +(pr.revenue - pr.cost - pr.expense).toFixed(2));
  assert.equal(pr.overBudget, false);

  // 3. Reconciliation 4-metrics & dual view (customer & supplier)
  const recC = await h.ok('GET', '/api/reconciliation/summary?partyType=customer');
  assert.equal(recC.total.receivable, 10000);
  assert.equal(recC.total.received, 6000);
  assert.equal(recC.total.balance, 4000);
  assert.equal(recC.summary.length, 1);
  assert.equal(recC.details.length, 1);
  assert.equal(recC.summary[0].byCurrency[0].currency, 'KES');

  const recS = await h.ok('GET', '/api/reconciliation/summary?partyType=supplier');
  assert.equal(recS.total.receivable, 6450);
  assert.equal(recS.total.balance, 6450);
  assert.equal(recS.summary[0].byCurrency[0].currency, 'USD');

  // 4. Multi-dimensional gross profit (project / customer / salesperson / product)
  for (const dim of ['project', 'customer', 'salesperson', 'product']) {
    const r = await h.ok('GET', `/api/reports/profit-dimensions?dimension=${dim}`);
    assert.equal(r.dimension, dim);
    assert.equal(r.total.revenue, 10000);
    assert.ok(r.rows.length >= 1);
  }
  const prodDim = await h.ok('GET', '/api/reports/profit-dimensions?dimension=product');
  assert.equal(prodDim.rows[0].label, 'Solar Lamp');
  assert.equal(prodDim.rows[0].qty, 4);
});

test('Phase 2 UI markers present in index.html', () => {
  for (const marker of ['dashBriefCard', 'data-dash-period', 'ordStatusPills', 'list-sum-bar', 'arapKpiBar', 'data-arap-v', 'rptDimCard', 'pmPnlWrap', 'prjPnlBox']) {
    assert.ok(html.includes(marker), `missing UI marker: ${marker}`);
  }
});
