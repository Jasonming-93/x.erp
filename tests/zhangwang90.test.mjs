import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
const enCatalog = JSON.parse(fs.readFileSync(path.join(root, 'src', 'vendor', 'i18n-en.json'), 'utf8'));

test('zhangwang90: medical and agri/grain modules are hidden in UI while keeping data compatibility', () => {
  assert.match(html, /const ZW_HIDDEN_MODS = new Set\(\['medical', 'agri'\]\);/);
  assert.match(html, /!ZW_HIDDEN_MODS\.has\(n\.mod\)/);
  assert.match(html, /Object\.entries\(META\.modules\)\.filter\(\(\[k\]\) => !ZW_HIDDEN_MODS\.has\(k\)\)/);
  assert.match(html, /Object\.entries\(groups\)\.filter\(\(\[m\]\) => !ZW_HIDDEN_MODS\.has\(m\)\)/);
  assert.doesNotMatch(html, /id="dUdiIn"/);
  assert.doesNotMatch(html, /中国农业银行XX支行/);
  assert.doesNotMatch(html, /销售、采购与粮食购销合同台账/);
  assert.doesNotMatch(html, /关联单据（销售\/采购\/粮食）/);
  assert.doesNotMatch(html, /opts:\['销售合同', '采购合同', '粮食购销合同', '通用合同'\]/);
});

test('zhangwang90: net-worth dedupe, mobile 4-order lists, stock logs, and home rows exist', () => {
  assert.match(html, /function zwFmtAcctLabel\(a\)/);
  assert.match(html, /k\.toLowerCase\(\) === n\.toLowerCase\(\)/);
  assert.match(html, /function renderMobileOrderList\(orderKind\)/);
  assert.match(html, /function renderMobileStockLogs\(\)/);
  assert.match(html, /function renderMobileNetWorthPage\(\)/);
  assert.match(html, /id="mbhGoAcctMgr"/);
  assert.match(html, /id="mbhEyeBtn"/);
  assert.match(html, /id="m2LogoutBtn"/);
  assert.match(html, /function ensureMbhTabBar\(activeOverride\)/);
});

test('zhangwang90: approvals, opening check, and 3-tab permissions modals exist', () => {
  assert.match(html, /async function openZwApprovalsModal\(/);
  assert.match(html, /async function openZwOpeningCheckModal\(/);
  assert.match(html, /function openZwPermTabsModal\(/);
  assert.match(html, /\/api\/finance\/approvals/);
  assert.match(html, /\/api\/amortizations/);
});

test('zhangwang90: product form includes income/cost categories and EN catalog fixes', () => {
  assert.match(html, /n:'incomeCategory'/);
  assert.match(html, /n:'costCategory'/);
  assert.match(html, /l:'成本价(（本位币）)?'/);
  assert.equal(enCatalog['经营分析'], 'Business Analysis');
  assert.equal(enCatalog['经营日报'], 'Daily Business Report');
  assert.equal(enCatalog['运营费用与利润率'], 'Operating Expenses & Profit Margin');
  assert.equal(enCatalog['分店'], 'Branch');
});
