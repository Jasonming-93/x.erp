import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { start } from './helpers/open-api.mjs';

const html = fs.readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');

test('New contract form defaults to KES even when baseCurrency is unset, and formats dynamically', () => {
  assert.ok(html.includes("(c?.currency || (isMultiCurrency() ? db.settings.baseCurrency : 'KES'))"), 'ctCur should default to KES');
  assert.ok(html.includes('const moneyPrice = (v, code) => { code = code || baseCurrency();'), 'moneyPrice should follow baseCurrency()');
  assert.ok(html.includes('function currencyUpper(v,code){code=code||baseCurrency();'), 'currencyUpper should follow baseCurrency()');
  assert.ok(!html.includes('回款进度（${esc(sumD.modeLabel)}）'), 'nested parentheses in dashboard ring title should be flattened');
});

test('New contract API defaults to KES when currency omitted', async (t) => {
  const h = await start();
  t.after(() => h.close());
  await h.ok('PUT', '/api/settings', { modules: ['sales', 'purchase', 'parties', 'contracts'], baseCurrency: 'KES', fxRates: { USD: 129, CNY: 18 } });
  const ct = await h.ok('POST', '/api/contracts', { title: 'Default KES Test', kind: '销售合同', partyType: 'customer', partyName: 'Test Co', amount: 5000 });
  assert.equal(ct.currency, 'KES');
  const exec = await h.ok('GET', `/api/contracts/${ct.id}/execution`);
  assert.equal(exec.currency, 'KES');
});
