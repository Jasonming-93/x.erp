import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const createI18n = require('../src/vendor/i18n.js');

test('Only zh-CN, en, and sw (Kiswahili) are configured; zh-TW and es are removed', () => {
  const keys = Object.keys(createI18n.LANGUAGES);
  assert.deepEqual(keys, ['zh-CN', 'en', 'sw']);
  assert.equal(createI18n.LANGUAGES.sw.label, 'Kiswahili');
  assert.equal(fs.existsSync(new URL('../src/vendor/i18n-zh-TW.json', import.meta.url)), false);
  assert.equal(fs.existsSync(new URL('../src/vendor/i18n-es.json', import.meta.url)), false);
  assert.equal(fs.existsSync(new URL('../src/vendor/i18n-en.json', import.meta.url)), true);
  assert.equal(fs.existsSync(new URL('../src/vendor/i18n-sw.json', import.meta.url)), true);
});

test('Legacy zh-TW and es preferences fall back cleanly to zh-CN without throwing', () => {
  for (const oldLang of ['zh-TW', 'es', 'fr']) {
    const storage = { getItem: () => JSON.stringify({ language: oldLang }), setItem() {} };
    const i18n = createI18n({ storage, languages: createI18n.LANGUAGES });
    assert.equal(i18n.getLanguage(), 'zh-CN');
  }
});

test('EN and SW catalogs load and translate Scheme A / Phase 2 / P0 labels', async () => {
  const en = JSON.parse(fs.readFileSync(new URL('../src/vendor/i18n-en.json', import.meta.url), 'utf8'));
  const sw = JSON.parse(fs.readFileSync(new URL('../src/vendor/i18n-sw.json', import.meta.url), 'utf8'));
  const i18n = createI18n({ languages: createI18n.LANGUAGES, catalogs: { en, sw } });

  await i18n.setLanguage('en', { persist: false });
  assert.equal(i18n.text('项目盈亏汇总'), 'Project P&L Summary');
  assert.equal(i18n.text('多维毛利分析'), 'Multi-Dimensional Gross Profit');
  assert.equal(i18n.text('分期收款计划'), 'Installment Collection Plan');
  assert.equal(i18n.text('账套本位币'), 'Base Currency');

  await i18n.setLanguage('sw', { persist: false });
  assert.equal(i18n.text('工作台'), 'Dashibodi');
  assert.equal(i18n.text('销售管理'), 'Mauzo');
  assert.equal(i18n.text('业务员'), 'Muuzaji');
  assert.equal(i18n.text('逾期金额'), 'Kiasi Kilichochelewa');
});
