import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');

test('mobilefix: More tab highlights more and SVG 5-tab bar replaces emojis', () => {
  assert.match(html, /const ZW_TAB_SVGS = \{/);
  assert.match(html, /aria-current="\$\{cur === k \? 'page' : 'false'\}"/);
  assert.match(html, /ui\.m2ActiveTab = mode === 'more' \? 'more' : mode;/);
  assert.doesNotMatch(html, /\['dashboard', '📒'/);
  assert.doesNotMatch(html, /\['inventory', '📦'/);
});

test('mobilefix: Net-Assets uses blue-top full page on mobile, Kenya-first sort, grouped Assets/Liabilities, no purple close', () => {
  assert.match(html, /if \(isMobileHomeViewport\(\)\) \{ renderMobileNetWorthPage\(\); return; \}/);
  assert.match(html, /function zwAcctSortRank\(a\)/);
  assert.match(html, /if \(\/现金\|cash\/\.test\(s\)\) return 10;/);
  assert.match(html, /if \(\/银行\|bank\|equity\|kcb/);
  assert.match(html, /if \(\/m-pesa\|mpesa\/\.test\(s\)\) return 30;/);
  assert.match(html, /if \(\/支付宝\|微信\|alipay\|wechat\/\.test\(s\)\) return 90;/);
  assert.match(html, /mbhTxt\('资产类', 'Assets'\)/);
  assert.match(html, /mbhTxt\('负债类', 'Liabilities'\)/);
  assert.match(html, /class="btn m2-fin-blue" id="m2NwAddAcct"/);
});

test('mobilefix: Mobile Finance page renders blue/white simplified layout with collapsible filters', () => {
  assert.match(html, /function renderMobileFinancePage\(\)/);
  assert.match(html, /id="m2FinFilterBox"/);
  assert.match(html, /id="m2FinAddBtn"/);
  assert.match(html, /id="m2FinDeskBtn"/);
  assert.match(html, /else if \(p === 'finance' && !ui\.m2FinForceDesk\) renderMobileFinancePage\(\);/);
});

test('mobilefix: Mobile Bookkeeping Home reserves bottom padding for Account Management & Ledger rows', () => {
  assert.match(html, /\.mbh-wrap\{padding-bottom:92px!important\}/);
  assert.match(html, /id="mbhGoAcctMgr"/);
  assert.match(html, /ZW_ICO\('b', 'B'\)/);
  assert.match(html, /ZW_ICO\('t', '≡'\)/);
});

test('mobilefix: Inventory and More mobile rows use geometric circle icons instead of emojis', () => {
  assert.doesNotMatch(html, /<span class="zw-cico g">📤<\/span>/);
  assert.doesNotMatch(html, /<span class="zw-cico g">👥<\/span>/);
  assert.doesNotMatch(html, /<span>📋 \$\{mbhTxt\('库存流水'/);
  assert.doesNotMatch(html, /<span>⚠️ \$\{mbhTxt\('库存预警'/);
  assert.doesNotMatch(html, /🙈/);
  assert.doesNotMatch(html, /id="mbhBellBtn"[^>]*>🔔</);
  assert.match(html, /const ZW_EYE_ON = '<svg/);
  assert.match(html, /margin-bottom:136px/);
  assert.match(html, /const rptMobIco = \{/);
  assert.match(html, /style="width:38px;height:38px;font-size:16px"/);
});
