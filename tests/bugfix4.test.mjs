import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');

test('bugfix4 1: modal form grid aligns 2 columns, widens label to 118px, shortens basic unit label, prevents footer clip', () => {
  assert.match(html, /\.modal \.form-grid\{display:grid!important;grid-template-columns:1fr 1fr!important/);
  assert.match(html, /\.modal \.field>span\{width:118px!important;flex:0 0 118px!important;text-align:right!important/);
  assert.match(html, /\.modal \.m-body\{padding:16px 20px 26px!important\}/);
  assert.match(html, /\{n:'unit', l:'基本单位', req:1/);
});

test('bugfix4 2: #shListBar uses static flow so table headers and subtitles are never overlapped', () => {
  assert.match(html, /body\.l95-single #shListBar\{display:flex!important;position:static!important/);
  assert.doesNotMatch(html, /body\.l95-single #shListBar\{display:flex!important;position:sticky/);
  assert.match(html, /\.content \.table-wrap thead th\{position:static!important/);
});

test('bugfix4 3: syncSidebarActive keeps sidebar highlight aligned on create/edit/full-page forms', () => {
  assert.match(html, /function syncSidebarActive\(pageId\)/);
  assert.match(html, /el\.classList\.toggle\('on', el\.dataset\.id === pageId\);/);
  assert.match(html, /syncSidebarActive\(isP \? 'purchase' : 'sales'\);/);
  assert.match(html, /syncSidebarActive\(p\);/);
});

test('bugfix4 4: SH_PAGE_LABELS maps myLeaves and all NAV camelCase keys to Chinese/EN/SW', () => {
  for (const key of ['myLeaves', 'purchaseRequests', 'shipping', 'production', 'engjobs', 'repairs', 'accounting', 'expenses', 'office', 'employees']) {
    assert.match(html, new RegExp(`\\b${key}: \\['[^']+'`), `Missing SH_PAGE_LABELS entry for ${key}`);
  }
  assert.match(html, /const navItem = typeof NAV !== 'undefined' \? NAV\.find\(n => n\.id === id\) : null;/);
});
