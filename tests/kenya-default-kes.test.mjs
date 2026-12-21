import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { start } from './helpers/open-api.mjs';

const html = fs.readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');

test('New ledger defaults to KES (KSh) with Kenya accounts and no GCash auto-seed', async t => {
  const h = await start();
  t.after(() => h.close());

  const d = await h.ok('GET', '/api/data');
  assert.equal(d.settings.baseCurrency, 'KES');
  assert.equal(d.settings.fxRates.USD.rate, 129);
  assert.equal(d.settings.fxRates.CNY.rate, 18);
  const kinds = (d.data.accounts || []).map(a => a.kind);
  assert.ok(!kinds.includes('GCash'));
});

test('Old PHP/GCash legacy FX panel is removed and replaced by unified KES Scheme A panel', () => {
  assert.ok(html.includes('id="maBase"'));
  assert.ok(html.includes('id="maRateUSD"'));
  assert.ok(html.includes('id="maRateCNY"'));
  assert.ok(!html.includes('id="fxPurchase"'));
  assert.ok(!html.includes('id="fxSales"'));
  assert.ok(!html.includes("'GCash'"));
});
