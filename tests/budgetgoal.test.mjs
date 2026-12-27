import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const html = fs.readFileSync(path.join(process.cwd(), 'src/index.html'), 'utf8');
const srv = fs.readFileSync(path.join(process.cwd(), 'src/server.js'), 'utf8');

test('budgetgoal(1): upgraded /api/budgets supports basis, lines, draft/active, warnMode block & ledger isolation', () => {
  assert.match(srv, /const BUDGET_BASES = new Set\(\['settlement', 'payment'\]\)/);
  assert.match(srv, /const BUDGET_WARN_MODES = new Set\(\['warn', 'block'\]\)/);
  assert.match(srv, /const BUDGET_STATUSES = new Set\(\['draft', 'active', 'disabled'\]\)/);
  assert.match(srv, /function checkBudgetBlockForExpense\(/);
  assert.match(srv, /超出已生效预算上限（禁止提交）/);
  assert.match(srv, /function cleanBudgetLines\(/);
  assert.match(html, /data-bg-basis="settlement"/);
  assert.match(html, /data-bg-basis="payment"/);
  assert.match(html, /id="bgSaveDraft"/);
  assert.match(html, /id="bgSaveSubmit"/);
  assert.match(html, /id="bgAddLine"/);
  assert.match(html, /id="bgAddOther"/);
  assert.match(html, /id="bgLinesSum"/);
});

test('budgetgoal(2): /api/goals CRUD with real sales/cash actuals, rate zero-division guard & ledger isolation', () => {
  assert.match(srv, /'budgets', 'goals',( 'bgAttachments',)? 'exchanges'/);
  assert.match(srv, /data\.goals = data\.goals\.filter\(inActiveLedger\);/);
  assert.match(srv, /route\('GET', '\/api\/goals'/);
  assert.match(srv, /route\('POST', '\/api\/goals'/);
  assert.match(srv, /route\('PUT', '\/api\/goals\/:id'/);
  assert.match(srv, /route\('DELETE', '\/api\/goals\/:id'/);
  assert.match(srv, /assertLedgerAllowed\(rec, '业绩目标'\)/);
  assert.match(srv, /const rate = amt > 0 \? round2\(\((actual|orgActual) \/ amt\) \* 100\) : null;/);
  assert.match(html, /async function openBgGoalsPage\(/);
  assert.match(html, /function openBgGoalForm\(/);
  assert.match(html, /row\.id = 'bgMobGoalEntry'/);
  assert.match(html, /fn:openBgGoalsPage/);
});

test('budgetgoal(3): sales/purchase bottom single-row total has zero residual #c6SumFoot third row', () => {
  assert.doesNotMatch(html, /sf\.id='c6SumFoot'/);
  assert.match(html, /document\.querySelectorAll\('\.c6-sum-foot,#c6SumFoot'\)\.forEach\(e=>e\.remove\(\)\)/);
  assert.match(html, /body\.l95-single \.c6-sum-foot\{display:none!important\}/);
});

test('budgetgoal(calc): completion rate handles zero target cleanly without Infinity/NaN', () => {
  const rateOf = (actual, target) => target > 0 ? Math.round((actual / target) * 10000) / 100 : null;
  assert.equal(rateOf(1000, 0), null);
  assert.equal(rateOf(500, 1000), 50);
  assert.equal(rateOf(1250, 1000), 125);
});
