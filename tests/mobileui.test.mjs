import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
const server = fs.readFileSync(path.join(root, 'src', 'server.js'), 'utf8');
const en = JSON.parse(fs.readFileSync(path.join(root, 'src', 'vendor', 'i18n-en.json'), 'utf8'));

test('mobileui: Zhangwang blue/card/circle-icon CSS is scoped inside <=768px', () => {
  assert.match(html, /linear-gradient\(180deg,#2f7de1 0%,#4590ec 100%\)/);
  assert.match(html, /background:#f5f6f8!important/);
  assert.match(html, /\.zw-cico\.g\{background:#10b981\}/);
  assert.match(html, /\.zw-cico\.r\{background:#ef4444\}/);
  assert.match(html, /\.zw-cico\.o\{background:#f59e0b\}/);
  assert.match(html, /\.zw-cico\.b\{background:#2f7de1\}/);
  assert.match(html, /\.pm-ie-row\{grid-template-columns:1fr!important/);
  assert.match(html, /#modal \.table-wrap\{overflow-x:auto!important/);
  assert.match(html, /\.card\.kpi \.v\{font-size:13px!important;line-height:1\.25!important;white-space:normal!important;overflow-wrap:anywhere!important/);
});

test('mobileui: orderModal has 保存再记 left of 保存 and preserves context on re-open', () => {
  assert.match(html, /id="oSaveNew">保存再记<\/button>` : ''\}<button class="btn primary" id="oSave">/);
  assert.match(html, /if \(\$\('#oSaveNew'\)\) \$\('#oSaveNew'\)\.onclick = \(\) => \{ window\._zwOrderSaveAndNew = true; \$\('#oSave'\)\.click\(\); \};/);
  assert.match(html, /const keep=\{partyId:outgoing\[C\.partyKey\]\|\|outgoing\.partyId\|\|'',date:outgoing\.date\|\|today\(\),currency:outgoing\.currency\|\|salesCurrency\(\),wh:outgoing\.wh\|\|outgoing\.storeId\|\|'',items:\[\]\}/);
});

test('mobileui: finAdd persists real party, tags, product, department, staff fields on server', () => {
  assert.match(server, /const finParty = str\(b\.party, 120\);/);
  assert.match(server, /const finTags = \[\.\.\.new Set\(rawTags/);
  assert.match(server, /const finProduct = str\(b\.product, 120\);/);
  assert.match(server, /const finDept = str\(b\.department, 80\);/);
  assert.match(server, /const finStaff = str\(b\.staff, 80\);/);
  assert.match(server, /\.\.\.extraFin,/);
  assert.match(html, /n:'tags', l:'标签（选填，逗号分隔）'/);
  assert.match(html, /n:'product', l:'关联产品（选填）'/);
  assert.match(html, /n:'department', l:'部门（选填）'/);
  assert.match(html, /n:'staff', l:'职员（选填）'/);
});

test('mobileui: EN catalog has Budget and new finAdd labels', () => {
  assert.equal(en['预算'], 'Budget');
  assert.equal(en['标签（选填，逗号分隔）'], 'Tags (optional, comma-separated)');
  assert.equal(en['关联产品（选填）'], 'Product (optional)');
  assert.equal(en['部门（选填）'], 'Department (optional)');
  assert.equal(en['职员（选填）'], 'Staff (optional)');
  assert.equal(en['如：差旅, 急件'], 'e.g. travel, urgent');
  assert.equal(en['可选择或输入'], 'Select or type');
  assert.equal(en['添加账户'], 'Add Account');
  assert.equal(en['收欠款'], 'Collect Debt');
  assert.equal(en['还欠款'], 'Pay Debt');
  assert.equal(en['更多记账'], 'More Bookkeeping');
});
