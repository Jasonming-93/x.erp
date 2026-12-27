import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const html = fs.readFileSync(path.join(process.cwd(), 'src/index.html'), 'utf8');
const srv = fs.readFileSync(path.join(process.cwd(), 'src/server.js'), 'utf8');

test('legacy3(1): real file attachment upload/download/delete/cleanup backend & security guards', () => {
  assert.match(srv, /const BG_ATT_DIR = path\.join\(DATA_DIR, 'attachments'\);/);
  assert.match(srv, /const BG_ATT_REJECT_EXT = new Set\(\['exe','sh','bat','cmd','ps1','html','htm','js','mjs','cjs','svg'/);
  assert.match(srv, /route\('POST', '\/api\/bg-attachments'/);
  assert.match(srv, /route\('GET', '\/api\/bg-attachments\/:id\/download'/);
  assert.match(srv, /route\('DELETE', '\/api\/bg-attachments\/:id'/);
  assert.match(srv, /route\('POST', '\/api\/bg-attachments\/cleanup'/);
  assert.match(srv, /'X-Content-Type-Options': 'nosniff'/);
  assert.match(srv, /'Content-Disposition': `attachment;/);
  assert.match(srv, /413/);
  assert.match(srv, /禁止穿越/);
  assert.match(srv, /assertLedgerAllowed\(rec, '附件'\)/);
  assert.match(srv, /deleteEntityBgAttachments\('budget', rec\.id\)/);
  assert.match(srv, /deleteEntityBgAttachments\('goal', rec\.id\)/);
  assert.match(html, /function bgRenderAttBox\(/);
  assert.match(html, /function bgBindAttBox\(/);
  assert.match(html, /Legacy link/);
});

test('legacy3(2): goal line matching priority, unmatched/ambiguous/duplicate & reconciliation', () => {
  assert.match(srv, /function resolveGoalLineMatch\(/);
  assert.match(srv, /matchStatus: 'unmatched', actual: null/);
  assert.match(srv, /matchStatus: 'ambiguous', actual: null/);
  assert.match(srv, /dept_emp_map/);
  assert.match(srv, /matchedLinesTotal/);
  assert.match(srv, /hasDuplicate/);
  assert.match(srv, /hasUnmatched/);
  assert.match(html, /mbhTxt\('未匹配','Unmatched'\)/);
  assert.match(html, /mbhTxt\('已匹配','Matched'\)/);
  assert.match(html, /mbhTxt\('重名歧义','Ambiguous'\)/);
  assert.match(html, /Matched Lines Sum/);
});

test('legacy3(3): EN sidebar widens to 156px (no Human Resources truncation) & topbar re-translates 业务->Business', () => {
  assert.match(html, /body\.c6-en \.sidebar\{width:156px!important\}/);
  assert.match(html, /body\.c6-en \.main\{margin-left:156px!important\}/);
  assert.match(html, /document\.body\.classList\.toggle\('c6-en', _loc\.startsWith\('en'\)\)/);
  assert.match(html, /if \(m\) b\.textContent = mbhTxt\(m\.zh, m\.en, m\.sw\);/);
});

test('legacy3-nudge2: contract real upload (legacy link compat + delete cleanup) & goal Other residual (no double-count)', () => {
  assert.match(html, /id="ctAttBox"/);
  assert.doesNotMatch(html, /id="ctAttName"/);
  assert.doesNotMatch(html, /id="ctAttUrl"/);
  assert.match(html, /_legacy: true/);
  assert.match(srv, /deleteEntityBgAttachments\('contract', o\.id\)/);
  assert.match(srv, /bindBgAttachments\(rec\.attachments, 'contract', rec\.id/);
  assert.match(srv, /all_other_residual/);
  assert.match(srv, /Math\.max\(0, orgActual - matchedSpecificTotal\)/);
});
