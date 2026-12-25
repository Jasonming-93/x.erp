import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const html = fs.readFileSync(path.join(root, 'src', 'index.html'), 'utf8');
const p1 = fs.readFileSync(path.join(root, 'src', 'p1-features.js'), 'utf8');
const en = JSON.parse(fs.readFileSync(path.join(root, 'src', 'vendor', 'i18n-en.json'), 'utf8'));

test('chong90: finAdd field order aligns with Zhangwang and includes 保存再记 left of 保存', () => {
  const start = html.indexOf('function finAdd(id)');
  assert.ok(start > 0);
  const block = html.slice(start, start + 3400);
  const order = ["n:'type'", "n:'party'", "n:'amount'", "n:'date'", "n:'account'", "n:'currency'", "n:'category'", "n:'projectId'", "n:'note'"];
  let prev = -1;
  for (const tok of order) {
    const idx = block.indexOf(tok);
    assert.ok(idx > prev, `Expected ${tok} after previous field in finAdd`);
    prev = idx;
  }
  assert.match(block, /id = 'zwSaveAndNew'/);
  assert.match(block, /textContent = '保存再记'/);
  assert.match(block, /foot\.insertBefore\(sn, okBtn\)/);
});

test('chong90: AR/AP partial write-off modal validates amounts and shows history', () => {
  assert.match(html, /function openZwPartialWriteOffModal\(partyType = 'customer'/);
  assert.match(html, /\/api\/party-payments\/batch/);
  assert.match(html, /核销金额不能为负数/);
  assert.match(html, /Write-off amount cannot be negative/);
  assert.match(html, /核销金额不能超过未结余额/);
  assert.match(html, /Write-off amount cannot exceed open balance/);
  assert.match(html, /Write-off History \(Last 8\)/);
});

test('chong90: WhatsApp field appears before phone/email and API normalizes Kenya +254', () => {
  const custBlock = html.slice(html.indexOf("customers: {title:'客户'"), html.indexOf("suppliers: {title:'供应商'"));
  assert.ok(custBlock.indexOf("n:'whatsapp'") < custBlock.indexOf("n:'phone'"));
  assert.ok(custBlock.indexOf("n:'phone'") < custBlock.indexOf("n:'email'"));
  assert.match(html, /const foot = `\$\{waBtn\}\$\{woBtn\}<button type="button" class="btn primary" id="p1DrEdit">编辑<\/button>`;/);
  assert.match(html, /disabled title="无号码，请先填写 WhatsApp 或电话"/);
  assert.match(p1, /if \(digits\.startsWith\('0'\) && digits\.length === 10\) digits = '254' \+ digits\.slice\(1\);/);
  assert.match(p1, /else if \(\/\^\[17\]\\d\{8\}\$\/\.test\(digits\)\) digits = '254' \+ digits;/);
});

test('chong90: project page has active/done tabs, dual-caliber bars, and metric row order', () => {
  assert.match(html, /data-pm-tab="active">进行中/);
  assert.match(html, /data-pm-tab="done">已完成/);
  assert.match(html, /data-pm-mode="profit">按利润/);
  assert.match(html, /data-pm-mode="cash">按收付款/);
  const metricHeader = '<th>项目</th><th class="num">预算</th><th class="num">应收</th><th class="num">实收</th><th class="num">未收</th><th class="num">成本</th><th class="num">费用</th><th class="num">利润</th><th class="num">回款率</th>';
  assert.ok(html.includes(metricHeader));
});

test('chong90: English catalog includes new labels and fixes fragment strings', () => {
  assert.equal(en['保存再记'], 'Save & New');
  assert.equal(en['选单收款核销'], 'Partial Write-Off');
  assert.equal(en['确认核销'], 'Confirm Write-Off');
  assert.equal(en['按利润'], 'By Profit');
  assert.equal(en['按收付款'], 'By Cash');
  assert.equal(en['WhatsApp 对账'], 'WhatsApp Statement');
  assert.equal(en['提示：核销金额不得为负，且不得超过单据未结余额'], 'Notice: Write-off amount cannot be negative or exceed the open balance.');
  assert.equal(en['留空默认使用最新汇率'], 'Leave blank for latest FX rate');
  assert.equal(en['收款核销'], 'Collect Payment');
  assert.equal(en['核销历史'], 'Write-off History');
});

test('chong90: AR/AP detail drawer shows write-off history and collect/pay action', () => {
  assert.match(html, /id="p1DrWo"/);
  assert.match(html, /核销历史（\$\{woHist\.length\}）/);
  assert.match(html, /openZwPartialWriteOffModal\(isC \? 'customer' : 'supplier', id\)/);
});
