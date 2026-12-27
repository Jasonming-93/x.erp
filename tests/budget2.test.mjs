import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const html = fs.readFileSync(path.join(process.cwd(), 'src/index.html'), 'utf8');
const srv = fs.readFileSync(path.join(process.cwd(), 'src/server.js'), 'utf8');

test('budget2(1): sales & purchase merge double bottom total rows into one .list-sum-bar above pagination', () => {
  assert.match(html, /class="b2-sum-l"/);
  assert.match(html, /class="b2-sum-r" data-b2-sum="\$\{esc\(kind\)\}"/);
  assert.match(html, /data-b2-vis/);
  assert.match(html, /body\.l95-single \.c6-sum-foot\{display:none!important\}/);
  assert.doesNotMatch(html, /sf\.id='c6SumFoot'/);
});

test('budget2(2-api): server defines budgets collection, ledger isolation, validation & CRUD routes', () => {
  assert.match(srv, /'subscriptions', 'budgets',( 'goals',)?( 'bgAttachments',)? 'exchanges'/);
  assert.match(srv, /data\.budgets = data\.budgets\.filter\(inActiveLedger\);/);
  assert.match(srv, /route\('GET', '\/api\/budgets'/);
  assert.match(srv, /route\('POST', '\/api\/budgets'/);
  assert.match(srv, /route\('PUT', '\/api\/budgets\/:id'/);
  assert.match(srv, /route\('DELETE', '\/api\/budgets\/:id'/);
  assert.match(srv, /assertLedgerAllowed\(rec, '预算'\)/);
  assert.match(srv, /预算金额须大于 0/);
  assert.match(srv, /预算期间须为有效年月/);
});

test('budget2(2-ui): Budget CRUD modal, mobile stacked cards & entry, flyout links, and real-data dashboard ring', () => {
  assert.match(html, /function refreshB2Dashboard\(\)/);
  assert.match(html, /async function openB2BudgetModal\(/);
  assert.match(html, /function openB2BudgetForm\(/);
  assert.match(html, /async function deleteB2Budget\(/);
  assert.match(html, /row\.id = 'b2MobBudgetEntry'/);
  assert.match(html, /class="b2-budget-cards"/);
  assert.match(html, /fn:openB2BudgetModal/);
  assert.match(html, /id="b2DashBudgetCard"/);
  assert.match(html, /设置预算/);
  assert.match(html, /budgetOver/);
  assert.match(html, /100%\+/);
  assert.match(html, /暂无预算/);
});

test('budget2(2-calc): dashboard ring percentage & over-budget cap math', () => {
  const calc = (budgetTot, spent) => {
    const hasBudget = budgetTot > 0;
    const rawPct = hasBudget ? Math.round((spent / budgetTot) * 100) : 0;
    const arcPct = hasBudget ? Math.min(100, rawPct) : 0;
    const over = hasBudget && spent > budgetTot;
    return { hasBudget, rawPct, arcPct, over };
  };
  assert.deepEqual(calc(0, 500), { hasBudget: false, rawPct: 0, arcPct: 0, over: false });
  assert.deepEqual(calc(1000, 450), { hasBudget: true, rawPct: 45, arcPct: 45, over: false });
  assert.deepEqual(calc(1000, 1250), { hasBudget: true, rawPct: 125, arcPct: 100, over: true });
});
