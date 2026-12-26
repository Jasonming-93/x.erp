import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');

test('mobile93: More and Settings are cleanly split (no duplicate combined branch)', () => {
  assert.doesNotMatch(html, /else if \(mode === 'more' \|\| mode === 'settings'\)/);
  assert.match(html, /else if \(mode === 'more'\) \{/);
  assert.match(html, /else if \(mode === 'settings'\) \{/);
  assert.match(html, /id="m93LangPick"/);
  assert.match(html, /ui\.zwSubAlertCount/);
  assert.match(html, /openZwLedgersManagerModal\('active'\)/);
  assert.match(html, /class="m2-logout-btn m93-logout"/);
});

test('mobile93: flat blue #2F7DE1, yellow FAB #FFC93C, full-bleed white groups, full-page modal sheet', () => {
  assert.match(html, /\.m93-full\{margin:10px 0!important/);
  assert.match(html, /\.m93-row\{min-height:48px!important/);
  assert.match(html, /\.mbh-pencil-fab\{background:#ffc93c!important/);
  assert.match(html, /min-height:100vh!important;display:flex!important;flex-direction:column!important/);
});

test('mobile93: white-top mobile order detail page with WhatsApp link and settle button exists', () => {
  assert.match(html, /function openMobileOrderDetailPage\(kind, id\)/);
  assert.match(html, /id="m93DetBack"/);
  assert.match(html, /id="m93DetPay"/);
  assert.match(html, /https:\/\/wa\.me\//);
});

test('mobile93: medical/agri stay hidden and zero Zhangwang brand strings', () => {
  assert.match(html, /const ZW_HIDDEN_MODS = new Set\(\['medical', 'agri'\]\);/);
  assert.doesNotMatch(html, /账王/);
});

test('mobile93-nudge: forced mbhWrap landing, single-row mobile list bar, and 2-button mobile order footer', () => {
  assert.match(html, /rawHash === '' \|\| rawHash === 'dashboard'/);
  assert.match(html, /function ensureMobileListBar\(\)/);
  assert.match(html, /function streamlineMobileOrderFooter\(\)/);
  assert.match(html, /m93-two-only/);
  assert.match(html, /m93-filt-collapsed/);
  assert.match(html, /mobile93-nudge2: ultra-clean single-layer mobile list pages/);
  assert.match(html, /body\.m93-filt-collapsed #view \.bulkbar\{display:none!important\}/);
});
