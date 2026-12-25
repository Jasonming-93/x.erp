import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
const srv = fs.readFileSync(path.join(root, 'src', 'server.js'), 'utf8');

test('shell6-b1: blue-white design tokens replace indigo root primary and shell elements exist', () => {
  assert.match(html, /--bg:#f5f6f8;/);
  assert.match(html, /--primary:#2f7de1;/);
  assert.match(html, /--green:#2eab66;/);
  assert.match(html, /--red:#f0544f;/);
  assert.match(html, /--orange:#f5a623;/);
  assert.match(html, /coWrap\.id = 'shCoWrap';/);
  assert.match(html, /mods\.id = 'shMods';/);
  assert.match(html, /tb\.id = 'shTabBar';/);
  assert.match(html, /fly\.id = 'shFlyout';/);
  assert.match(html, /fab\.id = 'shFabYellow';/);
  assert.match(html, /background:#ffc93c/);
});

test('shell6-b2: unified right filter/detail drawer, desktop calc keypad, and desktop net worth modal exist', () => {
  assert.match(html, /function openShRightDrawer\(/);
  assert.match(html, /function openShFilterDrawer\(/);
  assert.match(html, /function openZwDesktopCalcModal\(/);
  assert.match(html, /function openZwNetWorthModal\(/);
  assert.match(html, /btn\.id = 'zwDeskCalcInline';/);
});

test('shell6-b3: desktop dashboard 6-KPI brief, finance home 4-color tiles, and inventory blank guard exist', () => {
  assert.match(html, /function renderShDesktopDashboard\(/);
  assert.match(html, /class="sh-kpi6"/);
  assert.match(html, /function renderShFinanceHomeStrip\(/);
  assert.match(html, /box\.className = 'sh-fin-tiles';/);
  assert.match(html, /function ensureInventoryNotBlank\(/);
});

test('shell6-b4: ledger manager has active/disabled tabs and explicit isolation notice', () => {
  assert.match(html, /async function openZwLedgersManagerModal\(/);
  assert.match(html, /Isolation notice: Manual finance entries and home cash-flow summaries are isolated per ledger/);
  assert.match(srv, /if \(ctx\.body\?\.disabled !== undefined && !rec\.isDefault\) rec\.disabled = !!ctx\.body\.disabled;/);
});

test('shell6-b5: subscriptions v2 supports suspend/restore, activeCount, monthRenewalIncome, and WhatsApp phone', () => {
  assert.match(srv, /if \(sub\.suspended\) return 'suspended';/);
  assert.match(srv, /monthRenewalIncome/);
  assert.match(srv, /activeCount:/);
  assert.match(html, /id="zwSubPhone"/);
  assert.match(html, /data-sub-susp=/);
});

test('shell6-b6: medical/agri remain hidden and no Zhangwang brand leaks', () => {
  assert.match(html, /const ZW_HIDDEN_MODS = new Set\(\['medical', 'agri'\]\);/);
  assert.doesNotMatch(html, /账王/);
});

test('shell6b: dashboard single-layer, list filter wiring, ledger form no prompt in override', () => {
  assert.match(html, /shbHideOldDashboard/);
  assert.match(html, /shListBar/);
  assert.match(html, /openShFilterDrawer\(mbhTxt/);
  assert.match(html, /lgCo/);
  assert.match(html, /copyFrom/);
  assert.match(srv, /companyName: str\(ctx\.body\?\.companyName/);
  assert.match(html, /openShOrderDetailDrawer\(/);
  assert.match(html, /#shRemBtn,#shListBar,#shDashRoot,#shFinTiles\{display:none!important\}/);
  assert.match(html, /'基础数据', 'Master Data'/);
  assert.match(html, /'财务设置', 'Finance Settings'/);
  assert.match(html, /'系统管理', 'System Admin'/);
});
