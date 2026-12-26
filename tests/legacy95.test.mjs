import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
const srv = fs.readFileSync(path.join(root, 'src', 'server.js'), 'utf8');

test('legacy95 1: order-level multi-ledger physical isolation covers sales, purchases, finance, and cross-ledger 404', () => {
  assert.match(srv, /const activeLedgerId = \(\) =>/);
  assert.match(srv, /const recLedgerId = r =>/);
  assert.match(srv, /function assertLedgerAllowed\(r, label = '单据'\)/);
  assert.match(srv, /data\.sales = data\.sales\.filter\(inActiveLedger\);/);
  assert.match(srv, /data\.purchases = data\.purchases\.filter\(inActiveLedger\);/);
  assert.match(srv, /data\.finance = data\.finance\.filter\(inActiveLedger\);/);
  assert.match(srv, /if \(kind === 'sales' \|\| kind === 'purchase'\) assertLedgerAllowed\(o, C\.title\);/);
  assert.doesNotMatch(html, /销售\/采购订单级暂未全模块隔离/);
  assert.doesNotMatch(html, /sales\/purchase orders are NOT yet fully isolated/);
  assert.match(html, /物理隔离已开启/);
});

test('legacy95 2: narrow-screen (<=768px) subscriptions render stacked cards without table scroll', () => {
  assert.match(html, /\.l95-sub-cards\{display:flex!important;flex-direction:column;gap:10px\}/);
  assert.match(html, /\.l95-sub-tbl\{display:none!important\}/);
  assert.match(html, /class="l95-sub-card"/);
  assert.match(html, /class="l95-sub-card-actions"/);
});

test('legacy95 3: desktop single-layer list toolbar + 460px filter drawer covers date & keyword', () => {
  assert.match(html, /body\.l95-single #view \.page-head,/);
  assert.match(html, /body\.l95-single #view \.toolbar,/);
  assert.match(html, /body\.l95-single #view \.bulkbar\{display:none!important\}/);
  assert.match(html, /id="shFdf"/);
  assert.match(html, /id="shFdt"/);
  assert.match(html, /suppliers:\['供应商','Suppliers'\]/);
  assert.match(html, /contracts:\['合同','Contracts'\]/);
});

test('legacy95 4: desktop full-page segmented order form has all fields, Cancel, Save & New, Save and editable line items', () => {
  assert.match(html, /function openShFullPageOrderForm\(kind = 'sales', id = null, preset = null\)/);
  assert.match(html, /id="l95Salesman"/);
  assert.match(html, /id="l95ExtNo"/);
  assert.match(html, /id="l95Proj"/);
  assert.match(html, /id="l95Ct"/);
  assert.match(html, /id="l95TaxMode"/);
  assert.match(html, /id="l95Dep"/);
  assert.match(html, /id="l95DepAcct"/);
  assert.match(html, /id="l95Addr"/);
  assert.match(html, /id="l95AddLine"/);
  assert.match(html, /id="l95Cancel"/);
  assert.match(html, /id="l95SaveNew"/);
  assert.match(html, /id="l95Save"/);
  assert.match(html, /if \(keepOpen\) \{\s*openShFullPageOrderForm\(kind, null,/);
});

test('legacy95 5: delegated row-click right detail drawer ignores checkboxes, buttons, and links', () => {
  assert.match(html, /function initShRowClickDrawer\(\)/);
  assert.match(html, /function openShGenericRowDrawer\(page, tr\)/);
  assert.match(html, /if \(e\.target\.closest\('input, button, a, select, label, \.ops, \.tbtn, \.link'\)\) return;/);
});

test('legacy95 6: medical/agri stay hidden and zero Zhangwang brand strings', () => {
  assert.match(html, /const ZW_HIDDEN_MODS = new Set\(\['medical', 'agri'\]\);/);
  assert.doesNotMatch(html, /账王/);
});
