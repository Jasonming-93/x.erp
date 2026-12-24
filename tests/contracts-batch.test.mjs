import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { start } from './helpers/open-api.mjs';

const day = () => new Date().toLocaleDateString('en-CA');
const uid = () => crypto.randomUUID();

test('Contracts CRUD, order link, paymentNodes and execution summary', async (t) => {
  const h = await start();
  t.after(() => h.close());

  await h.ok('PUT', '/api/settings', {
    modules: ['inventory', 'products', 'sales', 'purchase', 'parties', 'finance', 'contracts'],
    docApprove: { in: false, out: false },
    baseCurrency: 'KES',
    fxRates: { USD: 129, CNY: 18 },
  });

  const cust = await h.ok('POST', '/api/customers', { name: 'Nairobi Mart', contact: 'Alice', phone: '+254700111222' });
  const prod = await h.ok('POST', '/api/products', { name: 'Solar Lamp', unit: 'pcs', cost: 500, price: 1000, stock: 50 });

  // 1. Create sales contract in KES with optional paymentNodes & editable no
  const ct = await h.ok('POST', '/api/contracts', {
    no: 'SC-2026-001',
    title: 'Annual Solar Supply',
    kind: '销售合同',
    partyType: 'customer',
    partyId: cust.id,
    partyName: cust.name,
    currency: 'KES',
    amount: 10000,
    endDate: '2026-12-31',
    project: 'PRJ-SOLAR',
    handler: 'Admin',
    attachmentName: 'signed.pdf',
    attachmentUrl: 'https://example.com/signed.pdf',
    status: '进行中',
    paymentNodes: [
      { phase: 'Deposit', planDate: '2026-01-15', ratio: 50, amount: 5000 },
      { phase: 'Balance', planDate: '2026-02-15', ratio: 50, amount: 5000 },
    ],
  });
  assert.equal(ct.no, 'SC-2026-001');
  assert.equal(ct.currency, 'KES');
  assert.equal(ct.paymentNodes.length, 2);

  // 2. Link a sales order in KES (6000) to the contract
  const so = await h.ok('POST', '/api/orders/sales', {
    partyId: cust.id,
    date: day(),
    salesperson: 'Admin',
    handler: 'Admin',
    contractId: ct.id,
    currency: 'KES',
    items: [{ productId: prod.id, qty: 6, price: 1000 }],
  });
  assert.equal(so.contractId, ct.id);
  assert.equal(so.contractNo, 'SC-2026-001');

  // Pay 2000 on that order
  await h.ok('POST', `/api/orders/sales/${so.id}/pay`, {
    amount: 2000,
    date: day(),
    method: 'M-Pesa',
    idempotencyKey: uid(),
  });

  // 3. Check execution summary
  const exec = await h.ok('GET', `/api/contracts/${ct.id}/execution`);
  assert.equal(exec.contractAmount, 10000);
  assert.equal(exec.orderedAmount, 6000);
  assert.equal(exec.paidAmount, 2000);
  assert.equal(exec.unpaidAmount, 4000);
  assert.equal(exec.executionPct, 60);
  assert.equal(exec.orders.length, 1);

  // 4. Create purchase contract without paymentNodes (optional!)
  const ct2 = await h.ok('POST', '/api/contracts', {
    title: 'Simple PO Contract',
    kind: '采购合同',
    partyType: 'supplier',
    partyName: 'China Factory',
    currency: 'USD',
    amount: 2000,
  });
  assert.equal(ct2.currency, 'USD');
  assert.equal(ct2.paymentNodes.length, 0);
});
