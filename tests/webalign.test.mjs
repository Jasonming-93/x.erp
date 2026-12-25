import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const html = fs.readFileSync(new URL('../src/index.html', import.meta.url), 'utf8');
const en = JSON.parse(fs.readFileSync(new URL('../src/vendor/i18n-en.json', import.meta.url), 'utf8'));

test('Warning strip always renders empty state when count is 0', () => {
  assert.ok(html.includes('id="p1AlertStrip"'));
  assert.ok(html.includes('暂无预警'));
});

test('Customer/supplier detail drawer trigger, row click delegate and Esc close exist', () => {
  assert.ok(html.includes('data-party-drawer='));
  assert.ok(html.includes('function openPartyDetailDrawer('));
  assert.ok(html.includes("#list-customers tbody tr, #list-suppliers tbody tr"));
  assert.ok(html.includes("e.key === 'Escape'"));
});

test('P1 popup modals and list footer totals exist in index.html', () => {
  for (const fn of ['openP1AgentsModal', 'openP1AttrsModal', 'openP1OpeningImportModal', 'openP1PrintTplModal']) {
    assert.ok(html.includes(`function ${fn}(`), `missing ${fn}`);
  }
  assert.ok(html.includes("mountList(type, {rows:() => db[type]"));
  assert.ok(html.includes('应收余额'));
  assert.ok(html.includes('筛选合计'));
});

test('English catalog covers webalign keys and has zero invoce / item(s) regressions', () => {
  for (const k of ['暂无预警', '代理分成', '属性字典', '期初导入', '打印模板', 'WhatsApp 对账', '最近单据']) {
    assert.ok(en[k], `missing EN entry for ${k}`);
  }
  for (const [k, v] of Object.entries(en)) {
    assert.ok(!/invoce/i.test(v), `typo invoce found in ${k}: ${v}`);
    assert.ok(!/\bitem\(s\)|\border\(s\)|\bday\(s\)/i.test(v), `redundant (s) found in ${k}: ${v}`);
  }
});
