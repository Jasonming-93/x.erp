import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const html = fs.readFileSync(path.join(process.cwd(), 'src/index.html'), 'utf8');

test('clone6(1): topbar global search moved out of center slot into floating popover & button', () => {
  assert.match(html, /\.topbar \.top-center\{display:none!important/);
  assert.match(html, /\.topbar \.top-center\.c6-open\{display:flex!important\}/);
  assert.match(html, /sb\.id = 'shSearchBtn'/);
  assert.match(html, /String\(e\.key\)\.toLowerCase\(\) === 'k'/);
});

test('clone6(2): desktop sidebar short names & flyouts for sales/purchase/reports', () => {
  assert.match(html, /const C6_SHORT_NAV = \{/);
  assert.match(html, /function shortenDesktopSidebarLabels\(\)/);
  assert.match(html, /sales:\s*\{\s*cols:\s*2/);
  assert.match(html, /purchase:\s*\{\s*cols:\s*2/);
  assert.match(html, /reports:\s*\{\s*cols:\s*2/);
  assert.match(html, /shortenDesktopSidebarLabels\(\);\s*\n\}/);
});

test('clone6(3): flatter dashboard brief, SVG collection gauge, real budget ring with honest empty state', () => {
  assert.match(html, /class="c6-kpi6-flat"/);
  assert.match(html, /id="c6ColGauge"/);
  assert.match(html, /id="c6BudgetRing"/);
  assert.match(html, /hasBudget/);
  assert.match(html, /暂无预算/);
});

test('clone6(4): collapsible left group tree + merged single-row bottom summary + single-layer tabs hidden', () => {
  assert.match(html, /c6TreeWrap/);
  assert.match(html, /className='c6-tree'/);
  assert.match(html, /data-b2-sum=/);
  assert.match(html, /body\.l95-single #view \.tabs,\s*\n\s*body\.l95-single #view \.ord-pills\{display:none!important\}/);
});

test('clone6(5): full-page 3-tab product form + redundant attachment column skipped on products', () => {
  assert.match(html, /function openShFullPageProductForm\(/);
  assert.match(html, /data-c6pt="basic"/);
  assert.match(html, /data-c6pt="attr"/);
  assert.match(html, /data-c6pt="price"/);
  assert.match(html, /p==='products'&&typeof openShFullPageProductForm==='function'/);
  assert.match(html, /col&&key!=='products'&&cfg\.columns/);
});

test('clone6(6): single-line modal labels & shortened product/customer field labels', () => {
  assert.match(html, /\.modal \.field>span\{width:128px!important;flex:0 0 128px!important;white-space:nowrap!important/);
  assert.match(html, /\{n:'dec', l:'允许小数'/);
  assert.match(html, /\{n:'isBundle', l:'固定套餐'/);
  assert.match(html, /\{n:'volume', l:'体积 \(m³\)'/);
  assert.match(html, /\{n:'weight', l:'重量 \(kg\)'/);
  assert.match(html, /\{n:'shelfDays', l:'保质期 \(天\)'/);
  assert.doesNotMatch(html, /允许小数数量（按重量 \/ 长度卖的商品）/);
});

test('clone6-fix2: compact sales/purchase row actions More dropdown + nowrap order no/date + ellipsis party/product', () => {
  assert.match(html, /function compactOrderRowActions\(\)/);
  assert.match(html, /className = 'c6-more-btn'/);
  assert.match(html, /className = 'c6-more-menu'/);
  assert.match(html, /body\.l95-single #view \.tbl tbody tr td:nth-child\(2\)\{min-width:118px!important\}/);
  assert.match(html, /body\.l95-single #view \.tbl tbody tr td:nth-child\(4\)\{min-width:82px!important\}/);
  assert.match(html, /body\.l95-single #view \.tbl tbody tr td:nth-child\(3\)\{max-width:116px!important;overflow:hidden!important;text-overflow:ellipsis!important;white-space:nowrap!important\}/);
  assert.match(html, /body\.l95-single #view \.tbl tbody tr td:nth-child\(8\)\{width:78px!important;max-width:78px!important;white-space:nowrap!important\}/);
  assert.match(html, /body\.l95-single #view \.tbl tbody tr td:nth-child\(9\)\{white-space:nowrap!important;min-width:84px!important/);
  assert.match(html, /body\.l95-single #view \.ord-pills\{display:none!important\}/);
});
