import { test } from 'node:test';
import assert from 'node:assert/strict';
import { start } from './helpers/open-api.mjs';

const day = () => new Date().toLocaleDateString('en-CA');
const month = () => day().slice(0, 7);

test('P1-1 ~ P1-10 end-to-end backend verification', async (t) => {
  const h = await start();
  t.after(() => h.close());

  await h.ok('PUT', '/api/settings', {
    modules: ['inventory', 'products', 'sales', 'purchase', 'parties', 'finance', 'contracts', 'projects'],
    docApprove: { in: false, out: false },
    baseCurrency: 'KES',
    fxRates: { USD: 129, CNY: 18 },
    company: 'Kenya Trade Ltd',
  });

  // Base fixtures
  const cust = await h.ok('POST', '/api/customers', { name: 'Athi Mart', contact: 'Bob', phone: '+254711000111', level: 'VIP' });
  const prod = await h.ok('POST', '/api/products', { name: 'Inverter 3kW', unit: 'pcs', cost: 20000, price: 30000, stock: 10, safety: 15 });
  const bank = await h.ok('POST', '/api/accounts', { name: 'Equity KES', kind: '银行转账', opening: 100000 });
  const usdAcct = await h.ok('POST', '/api/accounts', { name: 'Equity USD', kind: '银行转账', opening: 0 });

  // P1-2: Company monthly expense budget
  const mbSet = await h.ok('PUT', '/api/budgets/monthly', { month: month(), total: 50000, byCategory: { Rent: 30000, Fuel: 20000 } });
  assert.equal(mbSet.budgetTotal, 50000);
  await h.ok('POST', '/api/finance', { date: day(), type: 'expense', category: 'Rent', amount: 35000, account: bank.id });
  const mbGet = await h.ok('GET', `/api/budgets/monthly?month=${month()}`);
  assert.equal(mbGet.spentTotal, 35000);
  assert.equal(mbGet.usedPct, 70);

  // P1-3: Account ledger, manual reconcile & FX exchange
  const fx = await h.ok('POST', '/api/fx-exchanges', {
    fromAccount: bank.id, toAccount: usdAcct.id,
    fromCurrency: 'KES', toCurrency: 'USD',
    fromAmount: 12900, toAmount: 100, date: day(), note: 'FX topup',
  });
  assert.equal(fx.fxExchange, true);
  assert.equal(fx.fxDiff, 0);
  const ledger = await h.ok('GET', `/api/accounts/${bank.id}/ledger`);
  assert.ok(ledger.rows.length >= 2);
  const finRow = ledger.rows.find(r => r.kind === 'finance');
  const rec = await h.ok('POST', `/api/finance/${finRow.id}/reconcile`, { reconciled: true });
  assert.equal(rec.reconciled, true);

  // P1-4: Customer price policy & guardrails
  await h.ok('PUT', '/api/settings/price-guardrails', {
    levelPrices: { VIP: { [prod.id]: 28000 } },
    minSalePrices: { [prod.id]: 25000 },
    maxPurchasePrices: { [prod.id]: 22000 },
  });
  const quote = await h.ok('GET', `/api/price-quote?productId=${prod.id}&customerId=${cust.id}&price=24000`);
  assert.equal(quote.resolvedPrice, 28000);
  assert.equal(quote.source, 'customer_level');
  assert.ok(quote.warnings.some(w => w.includes('最低销售价')));

  // P1-5: Project reserved inventory
  const resv = await h.ok('POST', '/api/inventory/reservations', { productId: prod.id, project: 'PRJ-A', qty: 7 });
  assert.equal(resv.availableQty, 3);
  const chkConflict = await h.ok('POST', '/api/inventory/reservations/check', { productId: prod.id, project: 'PRJ-B', qty: 5 });
  assert.equal(chkConflict.conflicts, true);
  assert.equal(chkConflict.freeStock, 3);

  // P1-6: Rule-based alerts (low stock triggered since stock=10 < safety=15)
  const alerts = await h.ok('GET', '/api/alerts');
  assert.ok(alerts.alerts.some(a => a.kind === 'low_stock'));

  // P1-7: Data scope permission (default OFF -> ON)
  const ds0 = await h.ok('GET', '/api/settings/data-scope');
  assert.equal(ds0.enabled, false);
  const ds1 = await h.ok('PUT', '/api/settings/data-scope', { enabled: true, scopedRoles: ['sales'] });
  assert.equal(ds1.enabled, true);

  // P1-8: Opening/Excel import validate & commit (keeps valid, reports invalid)
  const imp = await h.ok('POST', '/api/opening-import/commit', {
    type: 'openingAR',
    rows: [
      { partyName: 'Client OK', amount: 5000, currency: 'KES', dueDate: day() },
      { partyName: '', amount: -10, currency: 'KES' },
    ],
  });
  assert.equal(imp.imported, 1);
  assert.equal(imp.errorCount, 1);

  // P1-9: Reminder rules, aging analysis & custom print template
  await h.ok('PUT', '/api/reminder-rules', { rules: [{ event: 'contract_expiry', daysBefore: 30, repeat: 'weekly', target: 'admin', enabled: true }] });
  const ct = await h.ok('POST', '/api/contracts', { title: 'Soon Expiry', kind: '销售合同', partyType: 'customer', partyName: 'Athi Mart', currency: 'KES', amount: 1000, endDate: day() });
  const rem = await h.ok('GET', '/api/reminders/active');
  assert.ok(rem.items.some(i => i.target === ct.id));
  const aging = await h.ok('GET', '/api/reports/aging?partyType=customer');
  assert.ok(aging.buckets['0-30'] >= 0);
  const ptpl = await h.ok('PUT', '/api/print-templates/custom', { showKraPin: true, showMpesa: true, footerText: 'Asante sana!' });
  assert.equal(ptpl.footerText, 'Asante sana!');

  // P1-10: Misc pack (agents, other balances, WhatsApp link, product attributes, dashboard dual mode)
  const ag = await h.ok('POST', '/api/agents', { name: 'Agent Moses', phone: '+254722000111', commissionRate: 5, invoiceIssuer: 'company' });
  assert.equal(ag.commissionRate, 5);
  const ob = await h.ok('POST', '/api/other-balances', { kind: 'staff_loan', direction: 'receivable', partyName: 'Driver John', amount: 3000, currency: 'KES' });
  assert.equal(ob.kind, 'staff_loan');
  const wa = await h.ok('POST', '/api/statements/whatsapp-link', { phone: '+254 711 000 111', partyName: 'Athi Mart', balance: 4500, currency: 'KES' });
  assert.ok(wa.url.startsWith('https://wa.me/254711000111?text='));
  const attrs = await h.ok('PUT', '/api/product-attributes', { attributes: [{ name: 'Color', values: ['Black', 'White'] }] });
  assert.equal(attrs[0].name, 'Color');
  const dOrd = await h.ok('GET', '/api/p1/dashboard-summary?mode=order&scope=all');
  const dOcc = await h.ok('GET', '/api/p1/dashboard-summary?mode=occurred&scope=current');
  assert.equal(dOrd.mode, 'order');
  assert.equal(dOcc.mode, 'occurred');

  // P1-1: Project overview & group summary
  const prj = await h.ok('POST', '/api/projects', { idempotencyKey: 'prj-test-001', name: 'Solar Phase 1', groupName: 'Energy', budgetAmount: 100000, startDate: day(), endDate: day() });
  const prjOv = await h.ok('GET', `/api/projects/${prj.id}/overview`);
  assert.equal(prjOv.name, 'Solar Phase 1');
  const prjGrp = await h.ok('GET', '/api/projects/groups/summary');
  assert.ok(prjGrp.groups.length >= 1);

  // Period Lock (封账硬拦截 / 反封账解锁)
  const lk = await h.ok('POST', '/api/period-locks', { month: month(), note: 'Month closed' });
  assert.equal(lk.month, month());
  const chkLk = await h.ok('GET', `/api/period-locks/check?date=${day()}`);
  assert.equal(chkLk.locked, true);
  // Creating a finance entry in locked month must be blocked with 409
  await assert.rejects(() => h.ok('POST', '/api/finance', { date: day(), type: 'expense', category: 'Fuel', amount: 100, account: bank.id }), /409|已封账/);
  // Creating a sales order in locked month must be blocked with 409
  await assert.rejects(() => h.ok('POST', '/api/orders/sales', { partyId: cust.id, date: day(), handler: 'Admin', salesperson: 'Admin', items: [{ productId: prod.id, qty: 1, price: 30000 }] }), /409|已封账/);
  // Admin unlock restores writes
  await h.ok('DELETE', `/api/period-locks/${month()}`);
  const chkUnlk = await h.ok('GET', `/api/period-locks/check?date=${day()}`);
  assert.equal(chkUnlk.locked, false);
  const okFin = await h.ok('POST', '/api/finance', { date: day(), type: 'expense', category: 'Fuel', amount: 100, account: bank.id });
  assert.ok(okFin.id);

  // Notes Memo CRUD + search
  const nt = await h.ok('POST', '/api/notes', { title: 'Call Nairobi Mart', content: 'Confirm delivery schedule' });
  const ntList = await h.ok('GET', '/api/notes?q=nairobi');
  assert.equal(ntList.rows.length, 1);
  await h.ok('PUT', `/api/notes/${nt.id}`, { title: 'Called Nairobi Mart' });
  await h.ok('DELETE', `/api/notes/${nt.id}`);

  // Departments CRUD
  const dp = await h.ok('POST', '/api/departments', { name: 'Sales Dept', manager: 'Alice', note: 'Main team' });
  const dpList = await h.ok('GET', '/api/departments');
  assert.ok(dpList.rows.some(d => d.name === 'Sales Dept'));
  await h.ok('PUT', `/api/departments/${dp.id}`, { manager: 'Bob' });
  await h.ok('DELETE', `/api/departments/${dp.id}`);

  // Video walkthrough gaps: copy finance, tags/splits, profit-periods, entity-ie, recurring-entries
  const copied = await h.ok('POST', `/api/finance/${okFin.id}/copy`, { date: day() });
  assert.ok(copied.id && copied.id !== okFin.id);
  assert.ok(copied.note.includes('[复制]'));

  const metaOk = await h.ok('POST', `/api/finance/${okFin.id}/meta`, {
    tags: ['urgent', 'office'],
    splits: [{ category: 'Fuel', amount: 60 }, { category: 'Parking', amount: 40 }],
  });
  assert.equal(metaOk.tags.length, 2);
  assert.equal(metaOk.splits.length, 2);
  await assert.rejects(() => h.ok('POST', `/api/finance/${okFin.id}/meta`, { splits: [{ category: 'Fuel', amount: 50 }] }), /必须等于/);

  const ppM = await h.ok('GET', '/api/reports/profit-periods?granularity=month');
  const ppQ = await h.ok('GET', '/api/reports/profit-periods?granularity=quarter');
  assert.equal(ppM.granularity, 'month');
  assert.equal(ppQ.granularity, 'quarter');
  assert.ok(ppQ.rows.every(r => /Q[1-4]$/.test(r.period)));

  const ieDept = await h.ok('GET', '/api/reports/entity-ie?dim=department');
  assert.equal(ieDept.dim, 'department');
  assert.ok(ieDept.rows.length >= 1);

  const recTpl = await h.ok('POST', '/api/recurring-entries', { title: 'Office Rent', type: 'expense', category: 'Rent', amount: 25000, currency: 'KES', account: bank.id, dayOfMonth: 5 });
  const run1 = await h.ok('POST', '/api/recurring-entries/run', { month: month() });
  assert.equal(run1.createdCount, 1);
  const run2 = await h.ok('POST', '/api/recurring-entries/run', { month: month() });
  assert.equal(run2.createdCount, 0, 'recurring run must be idempotent per month');
  await h.ok('DELETE', `/api/recurring-entries/${recTpl.id}`);
});
