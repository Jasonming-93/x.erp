import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
const srv = fs.readFileSync(path.join(root, 'src', 'server.js'), 'utf8');
const sw = JSON.parse(fs.readFileSync(path.join(root, 'src', 'vendor', 'i18n-sw.json'), 'utf8'));

test('chong90b 1: mobile finAdd calculator keypad (+ - × ÷ =) exists without eval', () => {
  assert.match(html, /function zwEvalCalcExpr\(raw\)/);
  assert.match(html, /function attachMobileCalcKeypad\(\)/);
  assert.match(html, /if \(!isMobileHomeViewport\(\)\) return;\s*const amtIn = document\.querySelector\('#mform \[name=amount\]'\);/);
  assert.match(html, /id="zwCalcToggle"/);
  assert.match(html, /id="zwCalcPad"/);
  assert.match(html, /'C','÷','×','⌫'/);
  const fnMatch = html.match(/function zwEvalCalcExpr\(raw\) \{[\s\S]*?\n\}/);
  assert.ok(fnMatch, 'zwEvalCalcExpr function body found');
  assert.doesNotMatch(fnMatch[0], /\beval\b|new Function/);
});

test('chong90b 2: reminders center API and bell red dot exist', () => {
  assert.match(srv, /route\('GET', '\/api\/reminders'/);
  assert.match(html, /id="mbhBellDot"/);
  assert.match(html, /async function openZwRemindersModal\(\)/);
  assert.match(html, /async function refreshZwReminderBadge\(\)/);
  assert.match(html, /wrap\.querySelector\('#mbhBellBtn'\)\.onclick = \(\) => openZwRemindersModal\(\);/);
});

test('chong90b 3: multi-ledger switcher with swipe and backend isolation exists', () => {
  assert.match(srv, /'ledgers'/);
  assert.match(srv, /route\('GET', '\/api\/ledgers'/);
  assert.match(srv, /route\('POST', '\/api\/ledgers'/);
  assert.match(srv, /route\('POST', '\/api\/ledgers\/active'/);
  assert.match(srv, /route\('GET', '\/api\/ledgers\/:id\/summary'/);
  assert.match(html, /id="mbhLedgerBtn"/);
  assert.match(html, /id="mbhHeroSwipe"/);
  assert.match(html, /async function openZwLedgerSwitcherModal\(\)/);
  assert.match(html, /async function zwCycleLedger\(dir\)/);
  assert.match(html, /if \(ui\.zwActiveLedgerId && ui\.zwActiveLedgerId !== 'default'\) v\.ledgerId = ui\.zwActiveLedgerId;/);
});

test('chong90b 4: bank statement CSV import list and manual-only match UI exist', () => {
  assert.match(srv, /route\('GET', '\/api\/bank-statements'/);
  assert.match(html, /function zwParseBankCsv\(text\)/);
  assert.match(html, /async function openZwBankReconcileModal\(/);
  assert.match(html, /\/api\/bank-statements/);
  assert.match(html, /Manual match only \(no auto-posting\)/);
  assert.match(html, /onclick="openZwBankReconcileModal\(\)"/);
});

test('chong90b 5: Swahili core catalog covers major pages and mbhTxt supports sw', () => {
  assert.ok(Object.keys(sw).length >= 300, 'Expected >= 300 Swahili keys');
  for (const k of ['记账', '库存', '报表', '更多', '设置', '财务', '提醒中心', '银行对账', '订阅与到期管理', '计算器键盘', '切换账本', '资产负债表', '利润表']) {
    assert.ok(sw[k], `Missing Swahili translation for ${k}`);
  }
  assert.match(html, /if \(loc\.startsWith\('sw'\)\) return sw \|\| en \|\| zh;/);
});

test('chong90b 6: Kenya English default account names keep legacy kind compatibility', () => {
  assert.match(srv, /const ACCT_NAME = \{ 银行转账: 'Bank Account', 现金: 'Cash', 'M-Pesa': 'M-Pesa', 'Airtel Money': 'Airtel Money', PesaLink: 'PesaLink' \};/);
  assert.match(html, /if \(\(n === 'Bank Account' && k === '银行转账'\) \|\| \(n === 'Cash' && k === '现金'\)\) return esc\(n\);/);
});

test('chong90b 7: subscription v1 skeleton with configurable pricing and own company #1 exists', () => {
  assert.match(srv, /'subscriptions'/);
  assert.match(srv, /route\('GET', '\/api\/subscriptions'/);
  assert.match(srv, /route\('PUT', '\/api\/subscriptions\/config'/);
  assert.match(srv, /route\('POST', '\/api\/subscriptions\/:id\/payments'/);
  assert.match(srv, /id: 'sub_self', customerNo: 1, isSelf: true/);
  assert.match(html, /async function openZwSubscriptionModal\(\)/);
  assert.match(html, /onclick="openZwSubscriptionModal\(\)"/);
});

test('chong90b 8: medical and agri remain hidden and no Zhangwang branding leaks', () => {
  assert.match(html, /const ZW_HIDDEN_MODS = new Set\(\['medical', 'agri'\]\);/);
  assert.doesNotMatch(html, /账王/);
});
