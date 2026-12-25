'use strict';

// Modular P1 features (P1-1 ~ P1-10) for x.erp Kenya edition.
// Zero external dependencies; auto-initializes meta keys lazily so legacy ledgers stay 100% compatible.

function registerP1Routes(ctxApi) {
  const {
    route, list, get, put, del, tx, uid, str, today, isDate, round2, fail, audit,
    getMeta, setMeta, orderTotal, sum,
  } = ctxApi;

  const qGet = (ctx, k) => (ctx?.query && typeof ctx.query.get === "function" ? ctx.query.get(k) : ctx?.query?.[k]);
  const num = (v, d = 0) => {
    const x = Number(v);
    return Number.isFinite(x) ? x : d;
  };
  const safeArr = v => (Array.isArray(v) ? v : []);
  const settingsOf = () => getMeta('settings') || {};
  const baseCurOf = () => settingsOf().baseCurrency || 'KES';
  const fxRatesOf = () => settingsOf().fxRates || { USD: 129, CNY: 18 };
  const toBase = (amt, cur, rate) => {
    const v = num(amt);
    const b = baseCurOf();
    if (!cur || cur === b) return round2(v);
    const rawRate = fxRatesOf()[cur];
    const r = num(rate) || num(rawRate && typeof rawRate === "object" ? rawRate.rate : rawRate);
    return r > 0 ? round2(v * r) : round2(v);
  };
  const daysBetween = (d1, d2) => {
    const a = Date.parse(d1), b = Date.parse(d2);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
    return Math.floor((b - a) / 86400000);
  };

  // ---------------- P1-1: Project Overview & Group Summary ----------------
  function calcProjectStats(p) {
    const name = p.name || '';
    const matchProj = r => r && (r.project === name || r.projectId === p.id);
    const sales = list('sales').filter(o => o.status !== '已作废' && matchProj(o));
    const purchases = list('purchases').filter(o => o.status !== '已作废' && matchProj(o));
    const expenses = list('expenses').filter(e => e.status !== '已作废' && matchProj(e));
    const finance = list('finance').filter(f => matchProj(f));

    const receivable = round2(sum(sales, o => toBase(orderTotal(o), o.currency, o.exchangeRate)));
    const received = round2(sum(sales, o => toBase(o.received || 0, o.currency, o.exchangeRate)));
    const cost = round2(sum(purchases, o => toBase(orderTotal(o), o.currency, o.exchangeRate)));
    const expense = round2(sum(expenses, e => toBase(e.amount || e.total || 0, e.currency, e.exchangeRate)));
    const budget = round2(num(p.budgetAmount || p.budget));
    const profit = round2(receivable - cost - expense);
    const collectionRatePct = receivable > 0 ? round2((received / receivable) * 100) : 0;

    let timeProgressPct = 0;
    if (p.startDate && p.endDate) {
      const totalDays = Math.max(1, daysBetween(p.startDate, p.endDate));
      const elapsed = Math.max(0, Math.min(totalDays, daysBetween(p.startDate, today())));
      timeProgressPct = round2((elapsed / totalDays) * 100);
    }
    return {
      id: p.id, name, status: p.status || '进行中',
      parentId: p.parentId || '', groupName: p.groupName || '',
      startDate: p.startDate || '', endDate: p.endDate || '',
      budget, receivable, received, unpaid: round2(Math.max(0, receivable - received)),
      cost, expense, profit, collectionRatePct, timeProgressPct,
      overBudget: budget > 0 && (cost + expense) > budget,
      counts: { sales: sales.length, purchases: purchases.length, expenses: expenses.length, finance: finance.length },
      drilldown: {
        sales: sales.map(o => ({ id: o.id, no: o.no, date: o.date, status: o.status, amount: toBase(orderTotal(o), o.currency, o.exchangeRate) })),
        purchases: purchases.map(o => ({ id: o.id, no: o.no, date: o.date, status: o.status, amount: toBase(orderTotal(o), o.currency, o.exchangeRate) })),
        expenses: expenses.map(e => ({ id: e.id, no: e.no || '', date: e.date, category: e.category || '', amount: toBase(e.amount || e.total || 0, e.currency, e.exchangeRate) })),
        finance: finance.map(f => ({ id: f.id, date: f.date, type: f.type, category: f.category, amount: toBase(f.amount, f.currency, f.exchangeRate), ref: f.ref || '' })),
      },
    };
  }

  route('GET', '/api/projects/groups/summary', () => {
    const projs = list('projects');
    const groups = new Map();
    for (const p of projs) {
      const s = calcProjectStats(p);
      const gk = s.groupName || (s.parentId ? (get('projects', s.parentId)?.name || '未分组') : '未分组');
      const g = groups.get(gk) || { groupName: gk, count: 0, budget: 0, receivable: 0, received: 0, cost: 0, expense: 0, profit: 0, projects: [] };
      g.count++; g.budget += s.budget; g.receivable += s.receivable; g.received += s.received;
      g.cost += s.cost; g.expense += s.expense; g.profit += s.profit;
      g.projects.push({ id: s.id, name: s.name, status: s.status, profit: s.profit, collectionRatePct: s.collectionRatePct });
      groups.set(gk, g);
    }
    return {
      baseCurrency: baseCurOf(),
      groups: [...groups.values()].map(g => ({
        ...g,
        budget: round2(g.budget), receivable: round2(g.receivable), received: round2(g.received),
        cost: round2(g.cost), expense: round2(g.expense), profit: round2(g.profit),
        collectionRatePct: g.receivable > 0 ? round2((g.received / g.receivable) * 100) : 0,
      })),
    };
  });

  route('GET', '/api/projects/:id/overview', ctx => {
    const p = get('projects', ctx.params.id) || fail('项目不存在', 404);
    const children = list('projects').filter(x => x.parentId === p.id).map(calcProjectStats);
    return { baseCurrency: baseCurOf(), ...calcProjectStats(p), children };
  });

  // ---------------- P1-2: Company Monthly Expense Budget ----------------
  function monthlyBudgetStatus(month) {
    const mk = /^\d{4}-\d{2}$/.test(String(month || '')) ? month : today().slice(0, 7);
    const all = getMeta('monthlyBudgets') || {};
    const cfg = all[mk] || { total: 0, byCategory: {} };
    const exps = list('finance').filter(f => f.type === 'expense' && String(f.date || '').slice(0, 7) === mk && !f.nonCash && !['采购付款', '供应商预付款', '账户转账'].includes(f.category));
    const spentByCat = {};
    let spentTotal = 0;
    for (const f of exps) {
      const a = toBase(f.amount, f.currency, f.exchangeRate);
      spentTotal += a;
      const c = f.category || '其他支出';
      spentByCat[c] = round2((spentByCat[c] || 0) + a);
    }
    spentTotal = round2(spentTotal);
    const budgetTotal = round2(num(cfg.total));
    const usedPct = budgetTotal > 0 ? round2((spentTotal / budgetTotal) * 100) : 0;
    const catKeys = new Set([...Object.keys(cfg.byCategory || {}), ...Object.keys(spentByCat)]);
    const byCategory = [...catKeys].map(k => {
      const b = round2(num(cfg.byCategory?.[k]));
      const s = round2(num(spentByCat[k]));
      return { category: k, budget: b, spent: s, usedPct: b > 0 ? round2((s / b) * 100) : 0, overBudget: b > 0 && s > b };
    });
    return { month: mk, baseCurrency: baseCurOf(), budgetTotal, spentTotal, remaining: round2(budgetTotal - spentTotal), usedPct, overBudget: budgetTotal > 0 && spentTotal > budgetTotal, byCategory };
  }

  route('GET', '/api/budgets/monthly', ctx => monthlyBudgetStatus(qGet(ctx, "month")));
  route('PUT', '/api/budgets/monthly', ctx => tx(() => {
    const b = ctx.body || {};
    const mk = /^\d{4}-\d{2}$/.test(String(b.month || '')) ? b.month : today().slice(0, 7);
    const all = { ...(getMeta('monthlyBudgets') || {}) };
    const byCategory = {};
    if (b.byCategory && typeof b.byCategory === 'object') {
      for (const [k, v] of Object.entries(b.byCategory)) {
        const name = str(k, 40);
        if (name) byCategory[name] = round2(Math.max(0, num(v)));
      }
    }
    const catSum = sum(Object.values(byCategory), x => num(x));
    const total = b.total != null && b.total !== '' ? round2(Math.max(0, num(b.total))) : round2(catSum);
    all[mk] = { total, byCategory, updatedAt: new Date().toISOString() };
    setMeta('monthlyBudgets', all);
    audit(ctx, '设置月度费用预算', `${mk} ${total}`);
    return monthlyBudgetStatus(mk);
  }), { perm: 'finance' });

  // ---------------- P1-3: Account Ledger, Manual Reconcile & FX Exchange ----------------
  route('GET', '/api/accounts/:id/ledger', ctx => {
    const a = get('accounts', ctx.params.id) || fail('资金账户不存在', 404);
    const filterRec = qGet(ctx, "reconciled");
    const base = baseCurOf();
    const flows = list('finance').filter(f => f.account === a.id).map(f => ({
      id: f.id, kind: 'finance', date: f.date, type: f.type, category: f.category,
      currency: f.currency || base, amount: round2(num(f.amount)),
      baseAmount: toBase(f.amount, f.currency, f.exchangeRate),
      ref: f.ref || '', note: f.note || '', reconciled: !!f.reconciled, reconciledAt: f.reconciledAt || '',
    }));
    const transfers = list('acctTransfers').filter(t => t.from === a.id || t.to === a.id).map(t => ({
      id: t.id, kind: 'transfer', date: t.date, type: t.to === a.id ? 'income' : 'expense',
      category: t.fxExchange ? '资金汇兑' : '账户调拨',
      currency: t.currency || base, amount: round2(num(t.amount)),
      baseAmount: toBase(t.amount, t.currency, t.exchangeRate),
      ref: t.ref || t.id, note: t.note || '', reconciled: !!t.reconciled, reconciledAt: t.reconciledAt || '',
    }));
    let rows = [...flows, ...transfers].sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')));
    if (filterRec === '1' || filterRec === 'true') rows = rows.filter(r => r.reconciled);
    if (filterRec === '0' || filterRec === 'false') rows = rows.filter(r => !r.reconciled);
    const byCurrency = {};
    for (const r of rows) {
      const c = r.currency || base;
      const curObj = byCurrency[c] || { currency: c, balance: 0, baseBalance: 0 };
      const sign = r.type === 'income' ? 1 : -1;
      curObj.balance = round2(curObj.balance + sign * r.amount);
      curObj.baseBalance = round2(curObj.baseBalance + sign * r.baseAmount);
      byCurrency[c] = curObj;
    }
    return { account: { id: a.id, name: a.name, kind: a.kind, opening: round2(num(a.opening)) }, baseCurrency: base, byCurrency: Object.values(byCurrency), rows };
  }, { perm: 'finance' });

  route('POST', '/api/finance/:id/reconcile', ctx => tx(() => {
    const f = get('finance', ctx.params.id) || fail('流水不存在', 404);
    f.reconciled = ctx.body?.reconciled !== false;
    f.reconciledAt = f.reconciled ? new Date().toISOString() : '';
    f.reconciledBy = f.reconciled ? ctx.user.name : '';
    put('finance', f);
    audit(ctx, f.reconciled ? '手工对账标记' : '取消对账标记', `${f.ref || f.id} ${f.amount}`);
    return { id: f.id, reconciled: f.reconciled, reconciledAt: f.reconciledAt, reconciledBy: f.reconciledBy };
  }), { perm: 'finance' });

  route('POST', '/api/fx-exchanges', ctx => tx(() => {
    const b = ctx.body || {};
    const fromAcct = get('accounts', str(b.fromAccount, 64)) || fail('转出账户不存在');
    const toAcct = get('accounts', str(b.toAccount, 64)) || fail('转入账户不存在');
    if (fromAcct.id === toAcct.id) fail('转出和转入账户不能相同');
    const fromCur = ['KES', 'USD', 'CNY'].includes(b.fromCurrency) ? b.fromCurrency : baseCurOf();
    const toCur = ['KES', 'USD', 'CNY'].includes(b.toCurrency) ? b.toCurrency : baseCurOf();
    const fromAmount = round2(num(b.fromAmount));
    const toAmount = round2(num(b.toAmount));
    if (fromAmount <= 0 || toAmount <= 0) fail('兑换金额必须大于 0');
    const rate = round2(toAmount / fromAmount);
    const fromBase = toBase(fromAmount, fromCur, b.fromRate);
    const toBaseAmt = toBase(toAmount, toCur, b.toRate);
    const fxDiff = round2(toBaseAmt - fromBase);
    const dt = isDate(b.date) ? b.date : today();
    const ref = 'FX-' + dt.replace(/-/g, '') + '-' + uid().slice(-4).toUpperCase();
    const rec = { id: uid(), ref, date: dt, from: fromAcct.id, to: toAcct.id, fromCurrency: fromCur, toCurrency: toCur, fromAmount, toAmount, rate, fxDiff, amount: toBaseAmt, note: str(b.note, 200), fxExchange: true, operator: ctx.user.name, createdAt: new Date().toISOString() };
    put('acctTransfers', rec);
    put('finance', { id: uid(), date: dt, type: 'expense', category: '资金汇兑', amount: fromAmount, currency: fromCur, account: fromAcct.id, method: fromAcct.kind, ref, note: `汇兑转出 ${fromAmount} ${fromCur} → ${toAmount} ${toCur}`, operator: ctx.user.name });
    put('finance', { id: uid(), date: dt, type: 'income', category: '资金汇兑', amount: toAmount, currency: toCur, account: toAcct.id, method: toAcct.kind, ref, note: `汇兑转入（汇差 ${fxDiff >= 0 ? '+' : ''}${fxDiff} ${baseCurOf()}）`, operator: ctx.user.name });
    audit(ctx, '资金汇兑', `${ref} ${fromAmount} ${fromCur} → ${toAmount} ${toCur} (汇差 ${fxDiff})`);
    return rec;
  }), { perm: 'finance' });

  // ---------------- P1-4: Customer Price Policy & Guardrails ----------------
  route('GET', '/api/price-quote', ctx => {
    const prod = get('products', str(qGet(ctx, "productId"), 64)) || fail('商品不存在', 404);
    const cust = qGet(ctx, "customerId") ? get('customers', str(qGet(ctx, "customerId"), 64)) : null;
    const stdPrice = round2(num(prod.price));
    let resolved = stdPrice, source = 'standard';
    const custPrice = cust?.specialPrices?.[prod.id] ?? cust?.prices?.[prod.id];
    const rules = getMeta('priceGuardrails') || {};
    const levelPrice = cust?.level ? rules.levelPrices?.[cust.level]?.[prod.id] : undefined;
    if (custPrice != null && num(custPrice) > 0) {
      resolved = round2(num(custPrice)); source = 'customer_special';
    } else if (levelPrice != null && num(levelPrice) > 0) {
      resolved = round2(num(levelPrice)); source = 'customer_level';
    }
    const lastSale = list('sales').filter(o => o.status !== '已作废' && (!cust || o.customerId === cust.id))
      .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))
      .flatMap(o => safeArr(o.items)).find(i => i.productId === prod.id);
    const lastPrice = lastSale ? round2(num(lastSale.price)) : null;
    if (source === 'standard' && lastPrice && lastPrice > 0) {
      // Keep resolved as standard unless overridden, expose lastPrice hint
    }
    const minSalePrice = prod.minSalePrice != null ? round2(num(prod.minSalePrice)) : round2(num(rules.minSalePrices?.[prod.id] || 0));
    const maxPurchasePrice = prod.maxPurchasePrice != null ? round2(num(prod.maxPurchasePrice)) : round2(num(rules.maxPurchasePrices?.[prod.id] || 0));
    const checkPrice = qGet(ctx, "price") != null ? num(ctx.query.price) : resolved;
    const warnings = [];
    if (minSalePrice > 0 && checkPrice < minSalePrice) warnings.push(`低于最低销售价 ${minSalePrice}`);
    if (maxPurchasePrice > 0 && qGet(ctx, "kind") === 'purchase' && checkPrice > maxPurchasePrice) warnings.push(`高于最高采购价 ${maxPurchasePrice}`);
    return { productId: prod.id, customerId: cust?.id || '', resolvedPrice: resolved, source, standardPrice: stdPrice, lastPrice, minSalePrice, maxPurchasePrice, warnings };
  });

  route('PUT', '/api/settings/price-guardrails', ctx => tx(() => {
    const b = ctx.body || {};
    const cur = getMeta('priceGuardrails') || { levelPrices: {}, minSalePrices: {}, maxPurchasePrices: {} };
    const next = {
      levelPrices: b.levelPrices && typeof b.levelPrices === 'object' ? b.levelPrices : cur.levelPrices,
      minSalePrices: b.minSalePrices && typeof b.minSalePrices === 'object' ? b.minSalePrices : cur.minSalePrices,
      maxPurchasePrices: b.maxPurchasePrices && typeof b.maxPurchasePrices === 'object' ? b.maxPurchasePrices : cur.maxPurchasePrices,
    };
    setMeta('priceGuardrails', next);
    audit(ctx, '修改价格策略护栏', 'priceGuardrails');
    return next;
  }), { admin: true });

  // ---------------- P1-5: Project Reserved Inventory ----------------
  function getReservations() { return safeArr(getMeta('projectReservations')); }
  route('GET', '/api/inventory/reservations', ctx => {
    const pid = str(qGet(ctx, "productId"), 64);
    const all = getReservations().filter(r => r.qty > 0 && (!pid || r.productId === pid));
    const byProd = new Map();
    for (const r of all) {
      const e = byProd.get(r.productId) || { productId: r.productId, reservedQty: 0, items: [] };
      e.reservedQty = round2(e.reservedQty + num(r.qty));
      e.items.push(r);
      byProd.set(r.productId, e);
    }
    const summary = [...byProd.values()].map(e => {
      const p = get('products', e.productId);
      const totalStock = round2(num(p?.stock));
      return { ...e, productName: p?.name || '', totalStock, availableQty: round2(totalStock - e.reservedQty) };
    });
    return { rows: all, summary };
  });

  route('POST', '/api/inventory/reservations', ctx => tx(() => {
    const b = ctx.body || {};
    const prod = get('products', str(b.productId, 64)) || fail('商品不存在', 404);
    const project = str(b.project, 80) || fail('请填写预留项目');
    const qty = round2(num(b.qty));
    if (qty <= 0) fail('预留数量必须大于 0');
    const all = getReservations();
    const rec = { id: uid(), productId: prod.id, productName: prod.name, project, qty, sourcePoId: str(b.sourcePoId, 64), note: str(b.note, 200), createdAt: new Date().toISOString(), creator: ctx.user.name };
    all.push(rec);
    setMeta('projectReservations', all);
    audit(ctx, '项目预留库存', `${project} ${prod.name} ×${qty}`);
    const reservedTotal = round2(sum(all.filter(r => r.productId === prod.id), r => num(r.qty)));
    return { ...rec, totalStock: round2(num(prod.stock)), availableQty: round2(num(prod.stock) - reservedTotal) };
  }), { perm: 'inv.in' });

  route('POST', '/api/inventory/reservations/check', ctx => {
    const b = ctx.body || {};
    const prod = get('products', str(b.productId, 64)) || fail('商品不存在', 404);
    const qty = round2(num(b.qty));
    const project = str(b.project, 80);
    const others = getReservations().filter(r => r.productId === prod.id && r.project !== project && r.qty > 0);
    const reservedByOthers = round2(sum(others, r => num(r.qty)));
    const freeStock = round2(num(prod.stock) - reservedByOthers);
    const conflicts = qty > freeStock && reservedByOthers > 0;
    return { productId: prod.id, requestedQty: qty, totalStock: round2(num(prod.stock)), reservedByOthers, freeStock, conflicts, projects: [...new Set(others.map(r => r.project))] };
  });

  // ---------------- P1-6: Rule-based Alerts ----------------
  route('GET', '/api/alerts', () => {
    const cfg = getMeta('alertRules') || { overdueDays: 30, checkNegativeGp: true, checkLowStock: true, checkBudget: true };
    const alerts = [];
    const td = today();
    const base = baseCurOf();

    // 1. Overdue AR
    for (const o of list('sales')) {
      if (o.status === '已作废') continue;
      const unpaid = round2(orderTotal(o) - num(o.received));
      if (unpaid <= 0.01) continue;
      const refDate = o.dueDate || o.date;
      const age = daysBetween(refDate, td);
      if (age > num(cfg.overdueDays, 30)) {
        alerts.push({ kind: 'overdue_ar', severity: 'high', title: `逾期应收 ${o.no}`, detail: `逾期 ${age} 天，未结 ${round2(toBase(unpaid, o.currency, o.exchangeRate))} ${base}`, target: `sales:${o.id}` });
      }
    }
    // 2. Negative GP sales orders
    if (cfg.checkNegativeGp !== false) {
      for (const o of list('sales')) {
        if (o.status === '已作废') continue;
        const rev = toBase(orderTotal(o), o.currency, o.exchangeRate);
        const cost = round2(sum(safeArr(o.items), i => num(i.qty) * num(i.cost)));
        if (rev > 0 && cost > rev + 0.01) {
          alerts.push({ kind: 'negative_gp', severity: 'high', title: `负毛利销售单 ${o.no}`, detail: `收入 ${rev} < 成本 ${cost} (${base})`, target: `sales:${o.id}` });
        }
      }
    }
    // 3. Over-budget projects
    if (cfg.checkBudget !== false) {
      for (const p of list('projects')) {
        const s = calcProjectStats(p);
        if (s.overBudget) {
          alerts.push({ kind: 'project_over_budget', severity: 'medium', title: `项目超预算：${p.name}`, detail: `已用 ${round2(s.cost + s.expense)} / 预算 ${s.budget} ${base}`, target: `project:${p.id}` });
        }
      }
      const mb = monthlyBudgetStatus(td.slice(0, 7));
      if (mb.overBudget) {
        alerts.push({ kind: 'monthly_over_budget', severity: 'medium', title: `本月公司费用超预算 (${mb.month})`, detail: `已用 ${mb.spentTotal} / 预算 ${mb.budgetTotal} ${base} (${mb.usedPct}%)`, target: 'finance:budget' });
      }
    }
    // 4. Low stock
    if (cfg.checkLowStock !== false) {
      for (const p of list('products')) {
        if (num(p.safety) > 0 && num(p.stock) < num(p.safety)) {
          alerts.push({ kind: 'low_stock', severity: 'medium', title: `低库存预警：${p.name}`, detail: `当前 ${num(p.stock)} / 安全库存 ${num(p.safety)}`, target: `product:${p.id}` });
        }
      }
    }
    return { baseCurrency: base, rules: cfg, count: alerts.length, alerts };
  });

  // ---------------- P1-7: Salesperson Data Scope (default OFF) ----------------
  route('GET', '/api/settings/data-scope', () => getMeta('dataScope') || { enabled: false, scopedRoles: ['sales'] });
  route('PUT', '/api/settings/data-scope', ctx => tx(() => {
    const b = ctx.body || {};
    const next = { enabled: !!b.enabled, scopedRoles: safeArr(b.scopedRoles).map(x => str(x, 30)).filter(Boolean) };
    setMeta('dataScope', next);
    audit(ctx, '修改数据范围权限', next.enabled ? '启用' : '关闭');
    return next;
  }), { admin: true });

  // Server-enforced scoped query helper endpoint
  route('GET', '/api/sales/scoped', ctx => {
    const cfg = getMeta('dataScope') || { enabled: false, scopedRoles: ['sales'] };
    const all = list('sales').filter(o => o.status !== '已作废');
    const isPrivileged = ctx.user.role === 'admin' || ctx.user.role === 'owner' || ctx.perms.has('parties.all');
    if (!cfg.enabled || isPrivileged) return { scoped: false, rows: all };
    const roleScoped = !cfg.scopedRoles.length || cfg.scopedRoles.includes(ctx.user.role);
    if (!roleScoped) return { scoped: false, rows: all };
    const mine = all.filter(o => o.creatorId === ctx.user.id || o.handler === ctx.user.name || o.salesperson === ctx.user.name);
    return { scoped: true, rows: mine };
  });

  // ---------------- P1-8: 4-step Excel Import & Opening Import ----------------
  const OPENING_SCHEMAS = {
    products: ['sku', 'name', 'unit', 'cost', 'price', 'stock'],
    customers: ['name', 'contact', 'phone', 'openingBalance'],
    suppliers: ['name', 'contact', 'phone', 'openingBalance'],
    openingAR: ['partyName', 'amount', 'currency', 'dueDate'],
    openingAP: ['partyName', 'amount', 'currency', 'dueDate'],
    openingStock: ['sku', 'name', 'qty', 'unitCost'],
    openingCash: ['accountName', 'amount', 'currency'],
  };
  function validateOpeningRows(type, rows) {
    if (!OPENING_SCHEMAS[type]) fail('不支持的导入类型：' + type);
    const validRows = [], errorRows = [];
    safeArr(rows).forEach((r, idx) => {
      const errs = [];
      if (type === 'products' || type === 'openingStock') {
        if (!str(r?.name, 100) && !str(r?.sku, 60)) errs.push('缺少商品编码或名称');
        if (type === 'openingStock' && num(r?.qty) < 0) errs.push('数量不能为负');
      } else if (type === 'customers' || type === 'suppliers') {
        if (!str(r?.name, 100)) errs.push('缺少往来单位名称');
      } else if (type === 'openingAR' || type === 'openingAP') {
        if (!str(r?.partyName, 100)) errs.push('缺少往来单位');
        if (num(r?.amount) <= 0) errs.push('金额必须大于 0');
      } else if (type === 'openingCash') {
        if (!str(r?.accountName, 80)) errs.push('缺少账户名称');
      }
      if (errs.length) errorRows.push({ row: idx + 1, raw: r, reasons: errs });
      else validRows.push({ row: idx + 1, data: r });
    });
    return { type, columns: OPENING_SCHEMAS[type], total: safeArr(rows).length, validCount: validRows.length, errorCount: errorRows.length, validRows, errorRows };
  }
  route('POST', '/api/opening-import/validate', ctx => validateOpeningRows(str(ctx.body?.type, 30), ctx.body?.rows));
  route('POST', '/api/opening-import/commit', ctx => tx(() => {
    const type = str(ctx.body?.type, 30);
    const v = validateOpeningRows(type, ctx.body?.rows);
    let imported = 0;
    for (const item of v.validRows) {
      const r = item.data;
      if (type === 'products') {
        put('products', { id: uid(), sku: str(r.sku, 40) || 'P' + uid().slice(-6), name: str(r.name, 100), unit: str(r.unit, 20) || 'pcs', cost: round2(num(r.cost)), price: round2(num(r.price)), stock: round2(num(r.stock)), safety: 0, createdAt: today() });
      } else if (type === 'customers' || type === 'suppliers') {
        put(type, { id: uid(), name: str(r.name, 100), contact: str(r.contact, 60), phone: str(r.phone, 40), openingBalance: round2(num(r.openingBalance)), createdAt: today() });
      } else if (type === 'openingAR' || type === 'openingAP') {
        put('finance', { id: uid(), date: today(), type: type === 'openingAR' ? 'income' : 'expense', category: type === 'openingAR' ? '期初应收' : '期初应付', amount: round2(num(r.amount)), currency: r.currency || baseCurOf(), partyName: str(r.partyName, 100), dueDate: isDate(r.dueDate) ? r.dueDate : '', nonCash: true, isOpening: true, operator: ctx.user.name });
      } else if (type === 'openingStock') {
        put('products', { id: uid(), sku: str(r.sku, 40) || 'P' + uid().slice(-6), name: str(r.name, 100), unit: 'pcs', cost: round2(num(r.unitCost)), price: 0, stock: round2(num(r.qty)), isOpening: true, createdAt: today() });
      } else if (type === 'openingCash') {
        const acct = list('accounts').find(a => a.name === r.accountName);
        if (acct) { acct.opening = round2(num(r.amount)); put('accounts', acct); }
        else put('accounts', { id: uid(), name: str(r.accountName, 80), kind: '银行转账', opening: round2(num(r.amount)), currency: r.currency || baseCurOf(), createdAt: today() });
      }
      imported++;
    }
    audit(ctx, '期初/Excel导入', `${type} 成功 ${imported}，失败 ${v.errorCount}`);
    return { type, imported, errorCount: v.errorCount, errorRows: v.errorRows, policy: '仅导入校验通过行，失败行原样返回不静默丢弃' };
  }));

  // ---------------- P1-9: Reminder Rules, Aging Analysis & Print Template Designer ----------------
  route('GET', '/api/reminder-rules', () => safeArr(getMeta('reminderRules')));
  route('PUT', '/api/reminder-rules', ctx => tx(() => {
    const rules = safeArr(ctx.body?.rules).slice(0, 50).map(r => ({
      id: str(r.id, 40) || uid(),
      event: str(r.event, 40) || 'contract_expiry',
      daysBefore: Math.max(0, Math.min(365, Math.floor(num(r.daysBefore, 7)))),
      repeat: ['none', 'daily', 'every3days', 'weekly'].includes(r.repeat) ? r.repeat : 'none',
      target: str(r.target, 60) || 'admin',
      enabled: r.enabled !== false,
    }));
    setMeta('reminderRules', rules);
    return rules;
  }), { admin: true });

  route('GET', '/api/reminders/active', () => {
    const rules = safeArr(getMeta('reminderRules')).filter(r => r.enabled);
    const items = [];
    const td = today();
    for (const r of rules) {
      if (r.event === 'contract_expiry') {
        for (const c of list('contracts')) {
          if (!c.endDate || ['已完成', '已作废', '已终止'].includes(c.status)) continue;
          const left = daysBetween(td, c.endDate);
          if (left <= r.daysBefore) items.push({ ruleId: r.id, event: r.event, title: `合同到期提醒：${c.no}`, detail: `剩余 ${left} 天 (${c.endDate})`, target: c.id });
        }
      }
    }
    return { count: items.length, items };
  });

  route('GET', '/api/reports/aging', ctx => {
    const partyType = qGet(ctx, "partyType") === 'supplier' ? 'supplier' : 'customer';
    const isCust = partyType === 'customer';
    const col = isCust ? 'sales' : 'purchases';
    const paidKey = isCust ? 'received' : 'paid';
    const td = today();
    const buckets = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
    const byParty = new Map();
    for (const o of list(col)) {
      if (o.status === '已作废') continue;
      const unpaid = toBase(Math.max(0, orderTotal(o) - num(o[paidKey])), o.currency, o.exchangeRate);
      if (unpaid <= 0.01) continue;
      const age = Math.max(0, daysBetween(o.dueDate || o.date, td));
      const bk = age <= 30 ? '0-30' : age <= 60 ? '31-60' : age <= 90 ? '61-90' : '90+';
      buckets[bk] = round2(buckets[bk] + unpaid);
      const pid = o[isCust ? 'customerId' : 'supplierId'] || 'unknown';
      const pName = get(isCust ? 'customers' : 'suppliers', pid)?.name || '未指定';
      const row = byParty.get(pid) || { partyId: pid, partyName: pName, total: 0, '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
      row.total = round2(row.total + unpaid);
      row[bk] = round2(row[bk] + unpaid);
      byParty.set(pid, row);
    }
    return { partyType, baseCurrency: baseCurOf(), buckets, parties: [...byParty.values()].sort((a, b) => b.total - a.total) };
  });

  route('GET', '/api/print-templates/custom', () => getMeta('customPrintTemplates') || { showLogo: true, showKraPin: true, showVatNo: true, showMpesa: true, showRemarks: true, footerText: 'Thank you for your business.' });
  route('PUT', '/api/print-templates/custom', ctx => tx(() => {
    const b = ctx.body || {};
    const tpl = {
      showLogo: b.showLogo !== false,
      showKraPin: b.showKraPin !== false,
      showVatNo: b.showVatNo !== false,
      showMpesa: b.showMpesa !== false,
      showRemarks: b.showRemarks !== false,
      footerText: str(b.footerText, 240) || 'Thank you for your business.',
    };
    setMeta('customPrintTemplates', tpl);
    return tpl;
  }), { admin: true });

  // ---------------- P1-10: Misc Pack ----------------
  // Agents & commission
  route('GET', '/api/agents', () => safeArr(getMeta('agents')));
  route('POST', '/api/agents', ctx => tx(() => {
    const b = ctx.body || {};
    const name = str(b.name, 80) || fail('请填写代理商名称');
    const agents = safeArr(getMeta('agents'));
    const rec = { id: uid(), name, phone: str(b.phone, 40), commissionRate: round2(Math.max(0, Math.min(100, num(b.commissionRate)))), invoiceIssuer: b.invoiceIssuer === 'agent' ? 'agent' : 'company', createdAt: today() };
    agents.push(rec);
    setMeta('agents', agents);
    return rec;
  }));
  route('GET', '/api/agents/:id/commissions', ctx => {
    const a = safeArr(getMeta('agents')).find(x => x.id === ctx.params.id) || fail('代理商不存在', 404);
    const sales = list('sales').filter(o => o.status !== '已作废' && o.agentId === a.id);
    const rows = sales.map(o => {
      const amt = toBase(orderTotal(o), o.currency, o.exchangeRate);
      return { orderId: o.id, no: o.no, date: o.date, amount: amt, commission: round2(amt * a.commissionRate / 100) };
    });
    return { agent: a, baseCurrency: baseCurOf(), totalSales: round2(sum(rows, r => r.amount)), totalCommission: round2(sum(rows, r => r.commission)), rows };
  });

  // Other AR/AP types (deposit / staff_loan / on_behalf)
  route('GET', '/api/other-balances', () => safeArr(getMeta('otherBalances')));
  route('POST', '/api/other-balances', ctx => tx(() => {
    const b = ctx.body || {};
    const kind = ['deposit', 'staff_loan', 'on_behalf'].includes(b.kind) ? b.kind : fail('无效的往来类型');
    const direction = b.direction === 'payable' ? 'payable' : 'receivable';
    const amount = round2(num(b.amount));
    if (amount <= 0) fail('金额必须大于 0');
    const rows = safeArr(getMeta('otherBalances'));
    const rec = { id: uid(), kind, direction, partyName: str(b.partyName, 100) || fail('请填写对象名称'), currency: b.currency || baseCurOf(), amount, date: isDate(b.date) ? b.date : today(), note: str(b.note, 200), status: '未结清', createdAt: new Date().toISOString() };
    rows.push(rec);
    setMeta('otherBalances', rows);
    return rec;
  }));

  // WhatsApp statement wa.me link generator (manual send only) with Kenya +254 normalization
  route('POST', '/api/statements/whatsapp-link', ctx => {
    const b = ctx.body || {};
    let digits = String(b.phone || '').replace(/[^\d]/g, '');
    if (digits.startsWith('2540') && digits.length === 13) digits = '254' + digits.slice(4);
    else if (digits.startsWith('0') && digits.length === 10) digits = '254' + digits.slice(1);
    else if (/^[17]\d{8}$/.test(digits)) digits = '254' + digits;
    if (digits.length < 7) fail('请提供有效电话号码');
    const partyName = str(b.partyName, 100) || 'Customer';
    const balance = round2(num(b.balance));
    const cur = str(b.currency, 8) || baseCurOf();
    const company = settingsOf().company || 'x.erp';
    const msg = `${company} Statement Reminder\nDear ${partyName}, your current outstanding balance is ${cur} ${balance.toFixed(2)}. Please contact us for details. Thank you!`;
    return { phone: digits, message: msg, url: `https://wa.me/${digits}?text=${encodeURIComponent(msg)}` };
  });

  // Product attribute dictionary
  route('GET', '/api/product-attributes', () => safeArr(getMeta('productAttributes')));
  route('PUT', '/api/product-attributes', ctx => tx(() => {
    const attrs = safeArr(ctx.body?.attributes).slice(0, 50).map(a => ({
      name: str(a.name, 40),
      values: safeArr(a.values).map(v => str(v, 40)).filter(Boolean),
    })).filter(a => a.name);
    setMeta('productAttributes', attrs);
    return attrs;
  }), { perm: 'prod.edit' });

  // Dashboard dual-mode summary (order vs occurred) + multi-entity scope
  route('GET', '/api/p1/dashboard-summary', ctx => {
    const mode = qGet(ctx, "mode") === 'occurred' ? 'occurred' : 'order';
    const scope = qGet(ctx, "scope") === 'all' ? 'all' : 'current';
    const sales = list('sales').filter(o => o.status !== '已作废' && (mode === 'order' || ['已发货', '已完成'].includes(o.status)));
    const salesAmount = round2(sum(sales, o => toBase(orderTotal(o), o.currency, o.exchangeRate)));
    const receivedAmount = round2(sum(sales, o => toBase(o.received || 0, o.currency, o.exchangeRate)));
    const pendingShipAmount = round2(sum(list('sales').filter(o => o.status === '待发货'), o => toBase(orderTotal(o), o.currency, o.exchangeRate)));
    const mb = monthlyBudgetStatus(today().slice(0, 7));
    return {
      mode, scope,
      modeLabel: mode === 'occurred' ? '按发生，已出库' : '按订单，含待发货',
      baseCurrency: baseCurOf(),
      salesCount: sales.length, salesAmount, receivedAmount, pendingShipAmount,
      monthlyBudget: mb,
    };
  });

  // ---------------- Period Lock (封账 / 月结锁定) ----------------
  function getPeriodLocks() { return safeArr(getMeta("periodLocks")); }
  route("GET", "/api/period-locks", () => ({ locks: getPeriodLocks().sort((a, b) => String(b.month).localeCompare(String(a.month))) }));
  route("GET", "/api/period-locks/check", ctx => {
    const dt = str(qGet(ctx, "date"), 20) || today();
    const mk = dt.slice(0, 7);
    const hit = getPeriodLocks().find(x => x.month === mk);
    return { date: dt, month: mk, locked: !!hit, lock: hit || null };
  });
  route("POST", "/api/period-locks", ctx => tx(() => {
    const mk = str(ctx.body?.month, 7);
    if (!/^\d{4}-\d{2}$/.test(mk)) fail("请选择正确的月份（YYYY-MM）");
    const locks = getPeriodLocks();
    if (locks.some(x => x.month === mk)) fail(mk + " 已封账");
    const rec = { month: mk, note: str(ctx.body?.note, 160), lockedBy: ctx.user.name, lockedAt: new Date().toISOString() };
    locks.push(rec);
    setMeta("periodLocks", locks);
    audit(ctx, "月结封账", mk);
    return rec;
  }), { admin: true });
  route("DELETE", "/api/period-locks/:month", ctx => tx(() => {
    const mk = str(ctx.params.month, 7);
    const locks = getPeriodLocks();
    const idx = locks.findIndex(x => x.month === mk);
    if (idx === -1) fail("该月份未封账", 404);
    locks.splice(idx, 1);
    setMeta("periodLocks", locks);
    audit(ctx, "管理员反封账解锁", mk);
    return { ok: true, month: mk };
  }), { admin: true });

  // ---------------- Notes Memo (记事备忘 CRUD + 搜索) ----------------
  function getNotes() { return safeArr(getMeta('notes')); }
  route('GET', '/api/notes', ctx => {
    const q = String(qGet(ctx, 'q') || '').trim().toLowerCase();
    const rows = getNotes().filter(n => !q || (String(n.title || '') + ' ' + String(n.content || '')).toLowerCase().includes(q));
    return { rows: rows.sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || ''))) };
  });
  route('POST', '/api/notes', ctx => tx(() => {
    const b = ctx.body || {};
    const title = str(b.title, 100) || fail('请填写记事标题');
    const now = new Date().toISOString();
    const rec = { id: uid(), title, content: str(b.content, 2000), author: ctx.user.name, createdAt: now, updatedAt: now };
    const rows = getNotes(); rows.push(rec); setMeta('notes', rows);
    return rec;
  }));
  route('PUT', '/api/notes/:id', ctx => tx(() => {
    const rows = getNotes(), r = rows.find(x => x.id === ctx.params.id) || fail('记事不存在', 404);
    const b = ctx.body || {};
    r.title = str(b.title, 100) || r.title;
    if ('content' in b) r.content = str(b.content, 2000);
    r.updatedAt = new Date().toISOString();
    setMeta('notes', rows);
    return r;
  }));
  route('DELETE', '/api/notes/:id', ctx => tx(() => {
    const rows = getNotes(), idx = rows.findIndex(x => x.id === ctx.params.id);
    if (idx === -1) fail('记事不存在', 404);
    rows.splice(idx, 1); setMeta('notes', rows);
    return { ok: true };
  }));

  // ---------------- Departments (部门管理 CRUD) ----------------
  function getDepts() { return safeArr(getMeta('departments')); }
  route('GET', '/api/departments', () => ({ rows: getDepts() }));
  route('POST', '/api/departments', ctx => tx(() => {
    const b = ctx.body || {};
    const name = str(b.name, 60) || fail('请填写部门名称');
    const rows = getDepts();
    if (rows.some(d => d.name === name)) fail('部门名称已存在');
    const rec = { id: uid(), name, manager: str(b.manager, 60), note: str(b.note, 200), createdAt: today() };
    rows.push(rec); setMeta('departments', rows);
    return rec;
  }));
  route('PUT', '/api/departments/:id', ctx => tx(() => {
    const rows = getDepts(), r = rows.find(x => x.id === ctx.params.id) || fail('部门不存在', 404);
    const b = ctx.body || {};
    if (b.name) r.name = str(b.name, 60);
    if ('manager' in b) r.manager = str(b.manager, 60);
    if ('note' in b) r.note = str(b.note, 200);
    setMeta('departments', rows);
    return r;
  }));
  route('DELETE', '/api/departments/:id', ctx => tx(() => {
    const rows = getDepts(), idx = rows.findIndex(x => x.id === ctx.params.id);
    if (idx === -1) fail('部门不存在', 404);
    rows.splice(idx, 1); setMeta('departments', rows);
    return { ok: true };
  }));

  // ---------------- Video Walkthrough Gaps (Complete & Tested) ----------------
  // 1. Copy Finance Entry
  route('POST', '/api/finance/:id/copy', ctx => tx(() => {
    const src = get('finance', ctx.params.id) || fail('流水不存在', 404);
    const dt = isDate(ctx.body?.date) ? ctx.body.date : today();
    const rec = { ...src, id: uid(), date: dt, ref: '', note: (src.note ? src.note + ' ' : '') + '[复制]', operator: ctx.user.name, reconciled: false, reconciledAt: '', reconciledBy: '', createdAt: new Date().toISOString() };
    put('finance', rec);
    audit(ctx, '复制收支流水', `${src.id} -> ${rec.id}`);
    return rec;
  }), { perm: 'finance' });

  // 2. Finance Tags & Category Split validation
  route('POST', '/api/finance/:id/meta', ctx => tx(() => {
    const f = get('finance', ctx.params.id) || fail('流水不存在', 404);
    const b = ctx.body || {};
    if (Array.isArray(b.tags)) f.tags = [...new Set(b.tags.map(t => str(t, 30)).filter(Boolean))].slice(0, 20);
    if (Array.isArray(b.splits) && b.splits.length) {
      const cleaned = b.splits.map(x => ({ category: str(x.category, 40) || '其他', amount: round2(Math.max(0, num(x.amount))) })).filter(x => x.amount > 0);
      const splitSum = round2(sum(cleaned, x => x.amount));
      if (Math.abs(splitSum - round2(num(f.amount))) > 0.01) fail(`类别拆分合计 (${splitSum}) 必须等于流水金额 (${round2(num(f.amount))})`);
      f.splits = cleaned;
    }
    put('finance', f);
    return { id: f.id, tags: f.tags || [], splits: f.splits || [] };
  }), { perm: 'finance' });

  // 3. Profit Report by Month / Quarter
  route('GET', '/api/reports/profit-periods', ctx => {
    const gran = qGet(ctx, 'granularity') === 'quarter' ? 'quarter' : 'month';
    const keyOf = d => {
      const s = String(d || '');
      if (s.length < 7) return 'unknown';
      const y = s.slice(0, 4), m = Number(s.slice(5, 7));
      return gran === 'quarter' ? `${y}-Q${Math.ceil(m / 3)}` : s.slice(0, 7);
    };
    const buckets = new Map();
    const touch = k => buckets.get(k) || { period: k, revenue: 0, expense: 0, profit: 0 };
    for (const o of list('sales')) {
      if (o.status === '已作废') continue;
      const k = keyOf(o.date), b = touch(k);
      b.revenue = round2(b.revenue + toBase(orderTotal(o), o.currency, o.exchangeRate));
      buckets.set(k, b);
    }
    for (const f of list('finance')) {
      if (f.nonCash || f.type !== 'expense' || ['账户转账', '资金汇兑'].includes(f.category)) continue;
      const k = keyOf(f.date), b = touch(k);
      b.expense = round2(b.expense + toBase(f.amount, f.currency, f.exchangeRate));
      buckets.set(k, b);
    }
    const rows = [...buckets.values()].map(b => ({ ...b, profit: round2(b.revenue - b.expense) })).sort((a, b) => a.period.localeCompare(b.period));
    return { granularity: gran, baseCurrency: baseCurOf(), rows };
  });

  // 4. Income / Expense Report by Department / Staff / Party
  route('GET', '/api/reports/entity-ie', ctx => {
    const dim = ['department', 'staff', 'party'].includes(qGet(ctx, 'dim')) ? qGet(ctx, 'dim') : 'party';
    const map = new Map();
    for (const f of list('finance')) {
      if (f.nonCash || ['账户转账', '资金汇兑'].includes(f.category)) continue;
      const key = dim === 'department' ? (f.department || '未分部门') : dim === 'staff' ? (f.operator || f.handler || '未指定') : (f.partyName || f.category || '未指定');
      const row = map.get(key) || { name: key, income: 0, expense: 0, net: 0, count: 0 };
      const amt = toBase(f.amount, f.currency, f.exchangeRate);
      if (f.type === 'income') row.income = round2(row.income + amt);
      else row.expense = round2(row.expense + amt);
      row.net = round2(row.income - row.expense);
      row.count++;
      map.set(key, row);
    }
    return { dim, baseCurrency: baseCurOf(), rows: [...map.values()].sort((a, b) => Math.abs(b.net) - Math.abs(a.net)) };
  });

  // 5. Recurring Entries (定时记账 / 重复这一笔, idempotent per month)
  function getRecurring() { return safeArr(getMeta('recurringEntries')); }
  route('GET', '/api/recurring-entries', () => ({ rows: getRecurring() }));
  route('POST', '/api/recurring-entries', ctx => tx(() => {
    const b = ctx.body || {};
    const title = str(b.title, 80) || fail('请填写周期记账名称');
    const amount = round2(num(b.amount));
    if (amount <= 0) fail('金额必须大于 0');
    const rec = {
      id: uid(), title,
      type: b.type === 'income' ? 'income' : 'expense',
      category: str(b.category, 40) || (b.type === 'income' ? '其他收入' : '其他支出'),
      currency: ['KES', 'USD', 'CNY'].includes(b.currency) ? b.currency : baseCurOf(),
      amount, account: str(b.account, 64), dayOfMonth: Math.max(1, Math.min(28, Math.floor(num(b.dayOfMonth, 1)))),
      enabled: b.enabled !== false, lastRunMonth: '', createdAt: today(),
    };
    const rows = getRecurring(); rows.push(rec); setMeta('recurringEntries', rows);
    return rec;
  }), { perm: 'finance' });
  route('DELETE', '/api/recurring-entries/:id', ctx => tx(() => {
    const rows = getRecurring(), idx = rows.findIndex(x => x.id === ctx.params.id);
    if (idx === -1) fail('模板不存在', 404);
    rows.splice(idx, 1); setMeta('recurringEntries', rows);
    return { ok: true };
  }), { perm: 'finance' });
  route('POST', '/api/recurring-entries/run', ctx => tx(() => {
    const mk = /^d{4}-d{2}$/.test(String(ctx.body?.month || '')) ? ctx.body.month : today().slice(0, 7);
    const rows = getRecurring();
    const created = [];
    for (const r of rows) {
      if (!r.enabled || r.lastRunMonth === mk) continue;
      const dt = `${mk}-${String(r.dayOfMonth || 1).padStart(2, '0')}`;
      const fin = { id: uid(), date: dt, type: r.type, category: r.category, amount: r.amount, currency: r.currency || baseCurOf(), account: r.account || '', ref: 'REC-' + r.id.slice(-4), note: `[周期记账] ${r.title}`, operator: ctx.user.name, recurringId: r.id };
      put('finance', fin);
      r.lastRunMonth = mk;
      created.push(fin.id);
    }
    setMeta('recurringEntries', rows);
    audit(ctx, '执行周期记账', `${mk} 生成 ${created.length} 笔`);
    return { month: mk, createdCount: created.length, createdIds: created };
  }), { perm: 'finance' });

  // ---------------- Mobile2: Amortization (支出摊销) ----------------
  function getAmorts() { return safeArr(getMeta('amortizations')); }
  function addMonths(ym, n) {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 + n, 1);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }
  route('GET', '/api/amortizations', () => ({ baseCurrency: baseCurOf(), rows: getAmorts() }));
  route('POST', '/api/amortizations', ctx => tx(() => {
    const b = ctx.body || {};
    const title = str(b.title, 100) || fail('请填写摊销名称');
    const amount = round2(num(b.amount));
    const months = Math.max(1, Math.min(120, Math.floor(num(b.months, 12))));
    if (amount <= 0) fail('摊销金额必须大于 0');
    const startMonth = /^\d{4}-\d{2}$/.test(String(b.startMonth || '')) ? b.startMonth : today().slice(0, 7);
    const cur = ['KES', 'USD', 'CNY'].includes(b.currency) ? b.currency : baseCurOf();
    const key = str(b.idempotencyKey, 80);
    const all = getAmorts();
    if (key && all.some(x => x.idempotencyKey === key)) return all.find(x => x.idempotencyKey === key);
    const basePer = Math.floor((amount / months) * 100) / 100;
    const schedule = [];
    let rem = amount;
    for (let i = 0; i < months; i++) {
      const mAmt = i === months - 1 ? round2(rem) : basePer;
      rem = round2(rem - mAmt);
      const mk = addMonths(startMonth, i);
      const finId = uid();
      put('finance', { id: finId, date: mk + '-01', type: 'expense', category: '费用摊销', amount: mAmt, currency: cur, ref: 'AM-' + startMonth, note: `[摊销 ${i + 1}/${months}] ${title}`, operator: ctx.user.name, isAmortization: true, nonCash: true });
      schedule.push({ month: mk, amount: mAmt, financeId: finId, status: 'posted' });
    }
    const rec = { id: uid(), title, category: str(b.category, 40) || '费用摊销', currency: cur, amount, months, startMonth, status: 'active', schedule, ...(key ? { idempotencyKey: key } : {}), createdBy: ctx.user.name, createdAt: new Date().toISOString() };
    all.push(rec); setMeta('amortizations', all);
    audit(ctx, '创建支出摊销', `${title} ${amount} / ${months}月`);
    return rec;
  }), { perm: 'finance' });
  route('POST', '/api/amortizations/:id/cancel', ctx => tx(() => {
    const all = getAmorts();
    const rec = all.find(x => x.id === ctx.params.id) || fail('摊销记录不存在', 404);
    const cutoff = /^\d{4}-\d{2}$/.test(String(ctx.body?.fromMonth || '')) ? ctx.body.fromMonth : today().slice(0, 7);
    let cancelled = 0;
    for (const s of rec.schedule || []) {
      if (s.status === 'posted' && s.month > cutoff) {
        s.status = 'cancelled';
        const f = get('finance', s.financeId);
        if (f) { f.cancelled = true; f.nonCash = true; f.note = (f.note || '') + ' [已取消摊销]'; put('finance', f); }
        cancelled++;
      }
    }
    rec.status = cancelled > 0 && rec.schedule.every(s => s.status === 'cancelled') ? 'cancelled' : 'partial_cancelled';
    setMeta('amortizations', all);
    audit(ctx, '取消未摊销部分', `${rec.title} 取消 ${cancelled} 期`);
    return { id: rec.id, cancelledCount: cancelled, status: rec.status, schedule: rec.schedule };
  }), { perm: 'finance' });

  // ---------------- Mobile2: Finance Approval Flow (待审核/已通过/已驳回) ----------------
  route('GET', '/api/settings/finance-approval', () => getMeta('financeApprovalCfg') || { autoApprove: true });
  route('PUT', '/api/settings/finance-approval', ctx => tx(() => {
    const cfg = { autoApprove: ctx.body?.autoApprove !== false };
    setMeta('financeApprovalCfg', cfg);
    return cfg;
  }), { admin: true });
  route('GET', '/api/finance/approvals', ctx => {
    const st = qGet(ctx, 'status');
    const rows = list('finance').map(f => ({ id: f.id, date: f.date, type: f.type, category: f.category, amount: f.amount, currency: f.currency || baseCurOf(), note: f.note || '', approvalStatus: f.approvalStatus || 'pending', rejectReason: f.rejectReason || '', approvedBy: f.approvedBy || '' }))
      .filter(r => !st || r.approvalStatus === st);
    return { rows };
  }, { perm: 'finance' });
  route('POST', '/api/finance/:id/approval', ctx => tx(() => {
    const f = get('finance', ctx.params.id) || fail('流水不存在', 404);
    const action = str(ctx.body?.action, 20);
    if (action === 'approve') {
      f.approvalStatus = 'approved';
      f.approvedBy = ctx.user.name;
      f.approvedAt = new Date().toISOString();
      f.rejectReason = '';
    } else if (action === 'reject') {
      if (f.approvalStatus === 'approved') fail('已通过的流水不可直接驳回，请管理员先撤回', 409);
      f.approvalStatus = 'rejected';
      f.rejectReason = str(ctx.body?.reason, 200) || fail('请填写驳回原因');
      f.approvedBy = ctx.user.name;
    } else if (action === 'withdraw') {
      if (ctx.user.role !== 'admin') fail('仅管理员可撤回已审核流水', 403);
      f.approvalStatus = 'pending';
      f.approvedBy = '';
      f.approvedAt = '';
    } else fail('无效操作：approve / reject / withdraw');
    put('finance', f);
    audit(ctx, '账目审批-' + action, `${f.id} ${f.approvalStatus}`);
    return { id: f.id, approvalStatus: f.approvalStatus, rejectReason: f.rejectReason || '', approvedBy: f.approvedBy || '' };
  }), { perm: 'finance' });

  // ---------------- Mobile2: Minimal Assembly / Disassembly / Cost Adjust ----------------
  route('POST', '/api/inventory/assembly', ctx => tx(() => {
    const b = ctx.body || {};
    const mode = b.mode === 'disassemble' ? 'disassemble' : 'assemble';
    const finished = get('products', str(b.finishedProductId, 64)) || fail('成品不存在', 404);
    const qty = round2(num(b.qty));
    if (qty <= 0) fail('数量必须大于 0');
    const parts = safeArr(b.parts).filter(p => p && p.productId && num(p.qty) > 0);
    if (!parts.length) fail('请至少添加一项原料明细');
    const sign = mode === 'assemble' ? 1 : -1;
    for (const pt of parts) {
      const rp = get('products', str(pt.productId, 64)) || fail('原料不存在', 404);
      rp.stock = round2(num(rp.stock) - sign * num(pt.qty));
      put('products', rp);
    }
    finished.stock = round2(num(finished.stock) + sign * qty);
    put('products', finished);
    const doc = { id: uid(), mode, finishedProductId: finished.id, qty, parts, date: today(), operator: ctx.user.name, ref: (mode === 'assemble' ? 'ZZ-' : 'CF-') + uid().slice(-5).toUpperCase() };
    put('stockLogs', { id: uid(), date: today(), productId: finished.id, kind: mode === 'assemble' ? '组装入库' : '拆分出库', qty: sign * qty, ref: doc.ref, note: doc.ref, operator: ctx.user.name });
    audit(ctx, mode === 'assemble' ? '商品组装' : '商品拆分', `${doc.ref} ${finished.name} ×${qty}`);
    return doc;
  }), { perm: 'inv.in' });

  route('POST', '/api/inventory/cost-adjust', ctx => tx(() => {
    const b = ctx.body || {};
    const p = get('products', str(b.productId, 64)) || fail('商品不存在', 404);
    const newCost = round2(num(b.newCost));
    if (newCost < 0) fail('成本价不能为负');
    const oldCost = round2(num(p.cost));
    p.cost = newCost;
    put('products', p);
    put('stockLogs', { id: uid(), date: today(), productId: p.id, kind: '成本调整', qty: 0, ref: 'CB-' + uid().slice(-4).toUpperCase(), note: `${oldCost} -> ${newCost}`, operator: ctx.user.name });
    audit(ctx, '库存成本调整', `${p.name}: ${oldCost} -> ${newCost}`);
    return { productId: p.id, oldCost, newCost };
  }), { perm: 'inv.in' });

  // ---------------- Mobile2: Account Net Worth (净资产) ----------------
  route('GET', '/api/accounts/net-worth', () => {
    const accts = list('accounts').filter(a => !a.off);
    const base = baseCurOf();
    const acctRows = accts.map(a => {
      const fs = list('finance').filter(f => f.account === a.id && !f.nonCash && !f.cancelled);
      const bal = round2(num(a.opening) + sum(fs, f => (f.type === 'income' ? 1 : -1) * toBase(f.amount, f.currency, f.exchangeRate)));
      return { id: a.id, name: a.name, kind: a.kind, balance: bal };
    });
    const ar = round2(sum(list('sales').filter(o => o.status !== '已作废'), o => toBase(Math.max(0, orderTotal(o) - num(o.received)), o.currency, o.exchangeRate)));
    const ap = round2(sum(list('purchases').filter(o => o.status !== '已作废'), o => toBase(Math.max(0, orderTotal(o) - num(o.paid)), o.currency, o.exchangeRate)));
    const invVal = round2(sum(list('products'), p => Math.max(0, num(p.stock)) * Math.max(0, num(p.cost))));
    const cashTotal = round2(sum(acctRows, r => r.balance));
    const assetsTotal = round2(cashTotal + ar + invVal);
    const liabilitiesTotal = round2(ap);
    return { baseCurrency: base, netWorth: round2(assetsTotal - liabilitiesTotal), assetsTotal, liabilitiesTotal, cashTotal, accounts: acctRows, receivable: ar, payable: ap, inventoryValue: invVal };
  });
}

module.exports = { registerP1Routes };
