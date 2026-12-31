(function () {
  'use strict';

  const ROASTS = ['浅烘', '中浅烘', '中烘', '中深烘', '深烘'];
  const STATUS = {
    ready: { label: '可以喝了', icon: 'i-happy' },
    resting: { label: '养豆中', icon: 'i-sleep' },
    done: { label: '喝完了', icon: 'i-empty' }
  };
  const PROCESS_HINTS = ['水洗', '日晒', '蜜处理', '厌氧日晒', '厌氧发酵', '半水洗', '湿刨法', '酒酿处理'];
  const PROCESS_EMOJI = [[/厌氧|发酵|碳酸|酒酿|酵母/, '🫧'], [/蜜/, '🐝'], [/日晒|自然/, '☀️'], [/水洗|湿刨/, '💧']];
  const ORIGIN_HINTS = ['埃塞俄比亚', '肯尼亚', '哥伦比亚', '巴拿马', '中国云南', '厄瓜多尔', '危地马拉', '印度尼西亚', '巴西', '哥斯达黎加'];
  const SORTS = [['roast', '烘焙日期'], ['rating', '评分'], ['price', '克价']];
  const PH_COLORS = ['#5FA8D3', '#6FB43A', '#F2A93B', '#7CC3EC', '#C9664A', '#8CC63F'];
  const STAR = '<svg viewBox="0 0 24 24"><path d="M12 2.6l2.9 6 6.6.9-4.8 4.6 1.2 6.6L12 17.6l-5.9 3.1 1.2-6.6L2.5 9.5l6.6-.9z"/></svg>';
  const DASH = '\u2014';

  const $ = (s, r) => (r || document).querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (id, cls) => `<svg class="${cls || 'ic'}"><use href="#${id}"/></svg>`;
  const parse = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  const ymd = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const pad = (d) => d.getFullYear() + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0');
  const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };
  const diff = (a, b) => Math.round((b - a) / 864e5);
  const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
  const md = (d) => (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日';
  const uniq = (arr) => Array.from(new Set(arr.filter(Boolean)));
  const fmtG = (n) => Number.isInteger(n) ? String(n) : Number(n).toFixed(1);

  let beans = [];
  let drinks = [];
  let brews = [];
  let lastRaw = '';
  let pending = false;
  let detailBean = null;
  let detailBrew = null;
  const num = (v) => (v === '' || v == null ? null : Number(v));
  const state = {
    view: 'beans',
    f: { status: new Set(), brand: new Set(), origin: new Set(), roast: new Set(), process: new Set(), purchased: new Set() },
    sort: 'roast',
    heatOffset: 0,
    heatPick: ymd(today())
  };

  async function api(method, url, body) {
    const r = await fetch(url, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || '保存失败');
    return d;
  }

  let toastTimer;
  const canPop = (t) => typeof t.showPopover === 'function' && t.matches('[popover]');
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    if (canPop(t)) { if (!t.matches(':popover-open')) t.showPopover(); } else t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.matches(':popover-open') ? t.hidePopover() : t.classList.remove('show')), 2200);
  }

  /* ---------- 派生数据 ---------- */
  const drinksOf = (id) => drinks.filter((d) => d.beanId === id);
  const consumed = (b) => drinksOf(b.id).reduce((s, d) => s + (Number(d.grams) || 0), 0);
  const remaining = (b) => (b.finished ? 0 : (b.weight == null ? null : Math.max(0, b.weight - consumed(b) - (Number(b.consumedAdj) || 0))));
  const unitPrice = (b) => (b.price != null && b.weight ? b.price / b.weight : null);
  function readyDate(b) { const r = parse(b.roastDate); return r && b.restDays != null ? addDays(r, b.restDays) : null; }
  function statusOf(b) {
    if (b.finished) return 'done';
    if (b.weight != null && remaining(b) <= 0 && (consumed(b) > 0 || Number(b.consumedAdj) || 0)) return 'done';
    const r = readyDate(b);
    return r && r > today() ? 'resting' : 'ready';
  }
  function processEmoji(p) {
    for (const [re, e] of PROCESS_EMOJI) if (re.test(p || '')) return e;
    return '';
  }
  const ROAST_COLORS = { 浅烘: '#D8B88C', 中浅烘: '#B98F55', 中烘: '#966C3C', 中深烘: '#6C4523', 深烘: '#422713' };
  const roastIcon = (v) => (ROAST_COLORS[v] ? `<svg class="ic bean-ic" style="color:${ROAST_COLORS[v]}"><use href="#i-bean"/></svg>` : '');
  const beanLabel = (b) => b.brand + (b.name ? ' ' + b.name : '');
  function phColor(s) { let h = 0; for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PH_COLORS[h % PH_COLORS.length]; }
  function picHtml(b) {
    if (b.image) return `<img src="${esc(b.image)}" alt="" loading="lazy">`;
    return `<div class="ph" style="background:${phColor(b.brand)}"><span>${esc((b.brand || '豆').slice(0, 1))}</span></div>`;
  }
  function statusLabel(b) {
    const st = statusOf(b);
    if (st !== 'resting') return STATUS[st].label;
    const n = diff(today(), readyDate(b));
    return n > 0 ? '养豆中 · 还有 ' + n + ' 天' : '养豆中';
  }
  function starHtml(r, i) {
    const f = r >= i ? 'full' : (r >= i - 0.5 ? 'half' : '');
    return `<span class="st ${f}">${STAR}<span class="fill">${STAR}</span></span>`;
  }
  const starsHtml = (r) => '<span class="stars">' + [1, 2, 3, 4, 5].map((i) => starHtml(r, i)).join('') + '</span>';
  const pickerHtml = (r) => '<span class="picker">' + [1, 2, 3, 4, 5].map((i) => {
    const cls = r >= i ? 'full' : (r >= i - 0.5 ? 'half' : '');
    const btns = `<button type="button" data-r="${i - 0.5}" aria-label="${i - 0.5} 星"></button><button type="button" data-r="${i}" aria-label="${i} 星"></button>`;
    return `<span class="st ${cls}">${STAR}<span class="fill">${STAR}</span>${btns}</span>`;
  }).join('') + '</span>';
  function setPicker(el, r) {
    el.querySelectorAll('.st').forEach((s, i) => {
      s.classList.toggle('full', r >= i + 1);
      s.classList.toggle('half', r < i + 1 && r >= i + 0.5);
    });
  }

  /* ---------- 数据加载 ---------- */
  function applyData(d) { beans = d.beans || []; drinks = d.drinks || []; brews = d.brews || []; render(); }
  async function load() { const d = await api('GET', '/api/data'); lastRaw = JSON.stringify(d); applyData(d); }
  async function refresh() { try { await load(); } catch (e) { toast('刷新失败：' + e.message); } }
  setInterval(async () => {
    try {
      const d = await api('GET', '/api/data');
      const raw = JSON.stringify(d);
      if (raw === lastRaw) return;
      lastRaw = raw;
      if ($('dialog[open]')) { pending = true; return; }
      applyData(d);
    } catch (e) { /* 服务暂时不可用，稍后再试 */ }
  }, 5000);

  /* ---------- 豆子页 ---------- */
  function filtered() {
    const f = state.f;
    return beans.filter((b) =>
      (!f.status.size || f.status.has(statusOf(b))) &&
      (!f.brand.size || f.brand.has(b.brand || '')) &&
      (!f.origin.size || f.origin.has(b.origin || '')) &&
      (!f.roast.size || f.roast.has(b.roast || '')) &&
      (!f.process.size || f.process.has(b.process || '')) &&
      (!f.purchased.size || f.purchased.has((b.purchased || '').slice(0, 7))));
  }
  function sorted(list) {
    const byDate = (a, b) => (a.roastDate || '9999').localeCompare(b.roastDate || '9999');
    const s = state.sort;
    return list.slice().sort((a, b) => {
      if (s === 'roast') return byDate(a, b);
      if (s === 'rating') return (b.rating || 0) - (a.rating || 0);
      return (unitPrice(b) == null ? -Infinity : unitPrice(b)) - (unitPrice(a) == null ? -Infinity : unitPrice(a));
    });
  }
  function defaultFilter() {
    return Object.keys(state.f).every((k) => !state.f[k].size);
  }
  function renderFilters() {
    const f = state.f;
    const statusItems = [{ v: 'ready', t: STATUS.ready.label }, { v: 'resting', t: STATUS.resting.label }, { v: 'done', t: STATUS.done.label }];
    const ms = (key, label, values, val) => {
      val = val || ((b) => (key === 'process' ? b.process : b[key]) || '');
      const fEmoji = (k, v) => (k === 'roast' ? roastIcon(v) : k === 'process' ? processEmoji(v) : '');
    const rows = values.map((o) => { const em = fEmoji(key, o.v); return `<label><input type="checkbox" value="${esc(o.v)}" ${f[key].has(o.v) ? 'checked' : ''}><span>${em ? em + ' ' : ''}${esc(o.t)}</span><span class="ms-c">${beans.filter((b) => val(b) === o.v).length}</span></label>`; }).join('');
      const empty = key !== 'status' && beans.some((b) => !val(b)) ? `<label><input type="checkbox" value="" ${f[key].has('') ? 'checked' : ''}><span>未填写</span></label>` : '';
      return `<div class="mselect" data-key="${key}"><button type="button" class="ms-btn ${f[key].size ? 'on' : ''}">${label}${f[key].size ? `<b>${f[key].size}</b>` : ''}${icon('i-caret')}</button>
        <div class="ms-panel">${rows + empty || '<div class="ms-empty">还没有豆子</div>'}</div></div>`;
    };
    $('#filters').innerHTML =
      ms('status', '状态', statusItems, statusOf) +
      ms('roast', '烘焙程度', ROASTS.map((r) => ({ v: r, t: r }))) +
      ms('process', '处理法', uniq(beans.map((b) => b.process)).map((v) => ({ v, t: v }))) +
      ms('brand', '品牌', uniq(beans.map((b) => b.brand)).map((v) => ({ v, t: v }))) +
      ms('origin', '产国', uniq(beans.map((b) => b.origin)).map((v) => ({ v, t: v }))) +
      ms('purchased', '购买时间', uniq(beans.map((b) => (b.purchased || '').slice(0, 7))).sort().reverse().map((m) => ({ v: m, t: m.replace('-', '年') + '月' })), (b) => (b.purchased || '').slice(0, 7)) +
      (defaultFilter() ? '' : '<button type="button" class="link" data-clear>清除筛选</button>');
  }
  function cardHtml(b) {
    const st = statusOf(b);
    const ppg = unitPrice(b);
    const left = remaining(b);
    const pEmoji = processEmoji(b.process);
    const foot = left != null ? `剩 <b>${fmtG(left)}</b> g` : '克重未填';
    const price = ppg != null ? ` · <b>¥${ppg.toFixed(2)}/g</b>` : (b.price != null ? ` · <b>¥${b.price}</b>` : '');
    return `<article class="card ${st === 'done' ? 'done' : ''}" data-id="${esc(b.id)}" tabindex="0">
      <div class="pic">${picHtml(b)}<span class="state ${st}">${icon(STATUS[st].icon)}${statusLabel(b)}</span></div>
      <div class="ttl"><b>${esc(b.brand)}</b>${b.name ? `<span>${esc(b.name)}</span>` : ''}</div>
      <div class="sub">${esc([b.origin, b.region].filter(Boolean).join(' · ')) || DASH}</div>
      <div class="info">
        ${b.process ? `<div><i><em>PROCESS</em>处理法</i>${pEmoji ? pEmoji + ' ' : ''}${esc(b.process)}</div>` : ''}
        <div><i><em>ROAST</em>烘焙程度</i>${b.roast ? roastIcon(b.roast) + ' ' + esc(b.roast) : DASH}</div>
        <div><i><em>ROASTED</em>烘焙日期</i>${esc(b.roastDate)}</div>
        ${b.purchased ? `<div><i><em>BOUGHT</em>购买日期</i>${esc(b.purchased)}</div>` : ''}
      </div>
      <div class="foot"><span class="left">${foot}${price}</span>${b.rating ? starsHtml(b.rating) : '<span class="left">还没评价</span>'}</div>
    </article>`;
  }
  function renderBeans() {
    const active = beans.filter((b) => statusOf(b) !== 'done');
    const ready = active.filter((b) => statusOf(b) === 'ready').length;
    $('#stats').innerHTML = `<span class="stat ready">${icon('i-happy')}有 ${ready} 支豆子可以饮用</span>` +
      (active.length - ready ? `<span class="stat resting">${icon('i-sleep')}养豆中 ${active.length - ready} 支</span>` : '');
    renderFilters();
    $('#sort').innerHTML = SORTS.map(([k, t]) => `<button type="button" data-sort="${k}" class="${state.sort === k ? 'on' : ''}">${t}</button>`).join('');
    const list = sorted(filtered());
    const e = $('#empty');
    const groups = [['ready', '可以喝了'], ['resting', '养豆中'], ['done', '喝完了']];
    $('#grid').innerHTML = groups.map(([k, t]) => {
      const g = list.filter((b) => statusOf(b) === k);
      if (!g.length) return '';
      return `<section class="bgroup"><h3><span class="dot ${k}"></span>${t}<i>${g.length}</i></h3><div class="grid">${g.map(cardHtml).join('')}</div></section>`;
    }).join('');
    $('#grid').classList.toggle('hidden', !list.length);
    const total = list.reduce((s, b) => s + (Number(b.price) || 0), 0);
    $('#count').innerHTML = list.length
      ? '共 ' + list.length + ' 支' + (total ? ' · 共计 <b>¥' + (Math.round(total * 100) / 100).toFixed(2) + '</b>' : '')
      : '';
    e.classList.toggle('hidden', !!list.length);
    if (list.length) return;
    if (!beans.length) {
      e.innerHTML = `<svg viewBox="0 0 24 24" fill="#D9CDB8" style="width:76px;height:76px"><use href="#i-mascot"/></svg><p>还没有豆子。记下第一支，它就会出现在这里。</p><button type="button" class="btn pri" data-act="new-bean">${icon('i-plus')}新豆上架</button>`;
    } else {
      e.innerHTML = `<svg viewBox="0 0 24 24" fill="#D9CDB8" style="width:64px;height:64px"><use href="#i-beans"/></svg><p>没有符合筛选条件的豆子。</p><button type="button" class="btn" data-act="show-all">查看所有豆子</button>`;
    }
  }

  /* ---------- 热力图页 ---------- */
  function renderHeat() {
    const year = today().getFullYear() - state.heatOffset;
    const start = new Date(year, 0, 1);
    const end = new Date(year, 11, 31);
    const t = today();
    const sKey = ymd(start), eKey = ymd(end);
    const gridStart = addDays(start, -((start.getDay() + 6) % 7));
    const cols = Math.ceil((diff(gridStart, end) + 1) / 7);
    let lastM = -1;
    const byDay = {};
    let totalG = 0;
    let money = 0;
    drinks.forEach((d) => {
      if (d.date < sKey || d.date > eKey) return;
      byDay[d.date] = (byDay[d.date] || 0) + (Number(d.grams) || 0);
      totalG += Number(d.grams) || 0;
      const b = beans.find((y) => y.id === d.beanId);
      if (b && b.price && b.weight) money += (Number(d.grams) || 0) * (b.price / b.weight);
    });
    let cells = '';
    for (let i = 0; i < cols * 7; i++) {
      const d = addDays(gridStart, i);
      const key = ymd(d);
      if (d < start || d > end || d > t) { cells += '<i class="off"></i>'; continue; }
      const g = byDay[key] || 0;
      const lv = g <= 0 ? 0 : g < 15 ? 1 : g < 30 ? 2 : g < 45 ? 3 : 4;
      cells += `<i class="l${lv}${state.heatPick === key ? ' pick' : ''}" data-date="${key}" title="${md(d)}${g ? ' · ' + fmtG(g) + ' g' : ''}"></i>`;
    }
    const months = [];
    for (let c = 0; c < cols; c++) {
      const d = addDays(gridStart, c * 7);
      const m = (c === 0 ? start : d).getMonth();
      if (c === 0 || m !== lastM) { months.push(`<span style="grid-column-start:${c + 1}">${m + 1}月</span>`); lastM = m; }
    }
    $('#heat').innerHTML = cells;
    $('#heatMonths').innerHTML = months.join('');
    $('#heatRange').textContent = year + ' 年';
    $('#heatNext').disabled = state.heatOffset === 0;
    $('#heatStats').innerHTML = `<div class="hs"><b>${Object.keys(byDay).length}</b><span>天喝过咖啡</span></div><div class="hs"><b>${fmtG(totalG)}</b><span>克 · 总共喝掉</span></div><div class="hs"><b>¥${parseFloat(money.toFixed(2))}</b><span>这一年喝掉的花费</span></div>`;
    renderDay();
  }
  function renderDay() {
    const key = state.heatPick;
    const d = parse(key);
    const list = drinks.filter((x) => x.date === key);
    const total = list.reduce((s, x) => s + (Number(x.grams) || 0), 0);
    const rows = list.map((x) => {
      const b = beans.find((y) => y.id === x.beanId);
      return `<div class="day-row"><b>${fmtG(Number(x.grams) || 0)} g</b><span class="grow">${b ? esc(beanLabel(b)) : '<small>这支豆子已经删除</small>'}</span>
        <button type="button" class="icon-btn" data-edit-drink="${esc(x.id)}" title="修改">${icon('i-edit')}</button>
        <button type="button" class="icon-btn" data-del-drink="${esc(x.id)}" title="删除">${icon('i-trash')}</button></div>`;
    }).join('');
    $('#day').innerHTML = `<div class="day-head"><b>${md(d)}</b><span>${list.length ? list.length + ' 笔 · 共 ' + fmtG(total) + ' g' : '这一天还没有记录'}</span>
      <button type="button" class="btn sm" data-add-drink="${key}">${icon('i-plus')}添加一笔</button></div>
      ${rows || '<div class="day-empty">这一天还没有喝咖啡的记录。</div>'}`;
  }

  function render() {
    renderBeans();
    renderBrews();
    renderHeat();
  }

  /* ---------- 对话框 ---------- */
  function closeModal(dlg) { if (dlg.open) dlg.close(); }
  function show(dlg, html) {
    dlg.innerHTML = html;
    if (!dlg.open) dlg.showModal();
    const t = $('#toast');
    if (t.matches(':popover-open')) { t.hidePopover(); t.showPopover(); }
  }
  [$('#beanDlg'), $('#drinkDlg'), $('#brewDlg')].forEach((dlg) => {
    dlg.addEventListener('click', (e) => { if (e.target === dlg || e.target.closest('[data-x]')) closeModal(dlg); });
    dlg.addEventListener('close', () => { if (pending) { pending = false; render(); } });
  });

  /* 豆子详情 */
  const leftFormHtml = (b) => `<div class="d-note left-form">还剩 <input type="number" id="leftInput" min="0" step="1" value="${fmtG(remaining(b))}"> g
    <button type="button" class="btn sm pri" data-act="save-left">保存</button><button type="button" class="btn sm" data-act="cancel-left">取消</button>
    ${(Number(b.consumedAdj) || 0) ? '<button type="button" class="link" data-act="reset-left">恢复按饮用记录计算</button>' : ''}</div>`;
  function openDetail(id) {
    const b = beans.find((x) => x.id === id);
    if (!b) return;
    detailBean = b;
    const dlg = $('#beanDlg');
    const st = statusOf(b);
    const left = remaining(b);
    const ppg = unitPrice(b);
    const r = readyDate(b);
    const ex = b.extras || {};
    const kv = (label, val, ic, full) => (val ? `<div class="kv ${full ? 'full' : ''}"><i>${ic ? icon(ic) : ''}${label}</i><span>${val}</span></div>` : '');
    const leftHtml = left == null ? '' : `<button type="button" class="left-edit" data-act="edit-left" title="修改剩余克数">还剩 <b>${fmtG(left)} g</b>${icon('i-edit')}</button>`;
    const note = st === 'resting'
      ? `${md(r)} 开始可以喝${left != null ? '，' + leftHtml : ''}，还要再等 <b>${diff(today(), r)}</b> 天。`
      : st === 'done'
        ? `这支豆子已经喝完了。${b.finished ? '它是手动标记的，可以恢复为在库。' : '剩余克数已经是 0。'}`
        : `已经可以喝了${leftHtml ? '，' + leftHtml : ''}。`;
    const extras = [['庄园', ex.estate], ['处理站', ex.station], ['品种', ex.variety], ['海拔', ex.altitude], ['风味', ex.flavor], ['备注', ex.notes]]
      .filter((x) => x[1]).map((x) => `<div class="kv"><i>${x[0]}</i><span>${esc(x[1])}</span></div>`).join('');
    const pEmoji = processEmoji(b.process);
    show(dlg, `<div class="box">
      <button type="button" class="icon-btn x" data-x title="关闭">${icon('i-close')}</button>
      <div class="d-hero">
        <div class="d-pic">${picHtml(b)}<span class="state ${st}">${icon(STATUS[st].icon)}${statusLabel(b)}</span></div>
        <div>
          <div class="d-title"><b>${esc(b.brand)}</b>${b.name ? `<span>${esc(b.name)}</span>` : ''}</div>
          <div class="d-sub">${esc([b.origin, b.region].filter(Boolean).join(' · '))}</div>
          <div class="d-note">${note}</div>
          <div class="sec"><b>我的评价</b><div class="picker" id="dPicker">${pickerHtml(b.rating)}</div>
            <textarea class="d-review" id="dReview" placeholder="喝的时候记一句：风味、口感、下次还会不会买……">${esc(b.review)}</textarea></div>
        </div>
      </div>
      <div class="d-grid">
        ${kv('烘焙日期', esc(b.roastDate), 'i-calendar')}
        ${kv('养豆天数', b.restDays != null ? b.restDays + ' 天' : '', 'i-sleep')}
        ${kv('可以开始喝', r ? md(r) : '', 'i-happy')}
        ${kv('累计喝掉', fmtG(consumed(b)) + ' g', 'i-cup')}
        ${kv('处理法', b.process ? (pEmoji ? pEmoji + ' ' : '') + esc(b.process) : '')}
        ${kv('烘焙程度', b.roast ? roastIcon(b.roast) + ' ' + esc(b.roast) : '')}
        ${kv('价格', b.price != null ? '¥' + b.price : '', 'i-tag')}
        ${kv('购买日期', esc(b.purchased), 'i-calendar')}
        ${kv('克重', b.weight != null ? fmtG(b.weight) + ' g' : '')}
        ${kv('克价', ppg != null ? '¥' + ppg.toFixed(2) + '/g' : '', 'i-tag')}
        ${kv('购入平台', esc(b.platform), 'i-store')}
      </div>
      ${extras ? `<div class="sec"><b>补充信息</b><div class="d-grid" style="margin-top:4px">${extras}</div></div>` : ''}
      <div class="d-actions">
        <button type="button" class="btn" data-act="edit">${icon('i-edit')}编辑</button>
        <button type="button" class="btn" data-act="drink">${icon('i-cup')}记一笔喝了多少</button>
        ${(b.finished || st !== 'done') ? `<button type="button" class="btn" data-act="finish">${b.finished ? '恢复为在库' : '手动标记为已喝完'}</button>` : ''}
        <button type="button" class="btn warn" data-act="delete">${icon('i-trash')}删除</button>
      </div>
    </div>`);
    const save = async (patch) => {
      const d = await api('PUT', '/api/beans/' + b.id, patch);
      const i = beans.findIndex((x) => x.id === b.id);
      if (i >= 0) beans[i] = d.bean;
      lastRaw = JSON.stringify({ beans, drinks, brews });
      render();
      return d.bean;
    };
    $('#dPicker').addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-r]');
      if (!btn) return;
      const rating = Number(btn.dataset.r);
      const same = rating === b.rating;
      try {
        const nb = await save({ rating: same ? 0 : rating, review: $('#dReview').value });
        b.rating = nb.rating;
        setPicker($('#dPicker'), nb.rating);
      } catch (err) { toast(err.message); }
    });
    $('#dReview').addEventListener('blur', async () => {
      if ($('#dReview').value === (b.review || '')) return;
      try { b.review = (await save({ review: $('#dReview').value })).review; } catch (err) { toast(err.message); }
    });
  }

  /* 豆子表单 */
  const F = (label, inner, cls, ic) => `<div class="field ${cls || ''}"><label>${ic ? icon(ic) : ''}${label}</label>${inner}</div>`;
  const datalist = (id, values) => `<datalist id="${id}">${uniq(values).map((v) => `<option value="${esc(v)}">`).join('')}</datalist>`;
  const uploadHtml = () => `<div class="upload ${state.formImage ? 'has' : ''}">${state.formImage
    ? `<img src="${esc(state.formImage)}" alt=""><button type="button" class="icon-btn rm" data-rm-img title="移除图片">${icon('i-close')}</button>`
    : `${icon('i-plus')}<span>点击或拖进来<br>上传包装图</span>`}</div><input type="file" id="fileInput" accept="image/*" hidden>`;
  function compressImage(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1400 / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
      img.src = url;
    });
  }
  function setupUpload(dlg) {
    const wrap = $('#uploadWrap', dlg);
    const pick = (file) => (async () => {
      if (!file || !/^image\//.test(file.type)) return toast('请选择图片文件');
      const dataUrl = await compressImage(file);
      if (!dataUrl) return toast('这张图片读不出来');
      try { state.formImage = (await api('POST', '/api/upload', { dataUrl })).url; wrap.innerHTML = uploadHtml(); ppgOut(dlg); }
      catch (err) { toast(err.message); }
    })();
    wrap.addEventListener('click', (e) => {
      if (e.target.closest('[data-rm-img]')) { state.formImage = ''; wrap.innerHTML = uploadHtml(); return; }
      $('#fileInput', dlg).click();
    });
    $('#fileInput', dlg).addEventListener('change', (e) => pick(e.target.files[0]));
    wrap.addEventListener('dragover', (e) => { e.preventDefault(); wrap.classList.add('drag'); });
    wrap.addEventListener('dragleave', () => wrap.classList.remove('drag'));
    wrap.addEventListener('drop', (e) => { e.preventDefault(); wrap.classList.remove('drag'); pick(e.dataTransfer.files[0]); });
  }
  function ppgOut(dlg) {
    const p = num($('input[name="price"]', dlg).value), w = num($('input[name="weight"]', dlg).value);
    $('#ppgOut', dlg).innerHTML = p != null && w ? `<b>¥${(p / w).toFixed(2)}</b>/g` : '填了价格和克重后自动计算';
  }
  function openForm(b) {
    const dlg = $('#beanDlg');
    const v = (k) => esc(b ? (b[k] == null ? '' : b[k]) : '');
    const exv = (k) => esc(b && b.extras ? (b.extras[k] || '') : '');
    state.formImage = b ? b.image : '';
    state.formRoast = (b && b.roast) || '浅烘';
    state.formRating = (b && b.rating) || 0;
    state.formFinished = !!(b && b.finished);
    const inText = (name, extra) => `<input name="${name}" ${extra || ''} value="${v(name)}">`;
    const hasExtra = b && b.extras && Object.values(b.extras).some(Boolean);
    show(dlg, `<form class="box" id="beanForm" novalidate>
      <button type="button" class="icon-btn x" data-x>${icon('i-close')}</button>
      <div class="f-head"><h2>${b ? '编辑豆子' : '新豆上架'}</h2><p>带 * 的三项必填，其他都可以以后再补。</p></div>
      <div class="f-top">
        <div id="uploadWrap">${uploadHtml()}</div>
        <div class="form-grid">
          ${F('品牌 <em>*</em>', inText('brand', 'list="brandOpts" placeholder="填写品牌名"'), 'full', 'i-store')}
          ${F('豆名', inText('name', 'placeholder="区分同一品牌下的不同豆子"'))}
          ${F('处理法', inText('process', 'list="processOpts" placeholder="如 水洗"'))}
          ${F('产国', inText('origin', 'list="originOpts" placeholder="如 哥伦比亚"'), '', 'i-pin')}
          ${F('产区', inText('region', 'placeholder="如 慧兰"'))}
          ${F('烘焙程度', `<div class="seg" id="roastSeg">${ROASTS.map((r) => `<button type="button" data-roast="${r}" class="${state.formRoast === r ? 'on' : ''}">${r}</button>`).join('')}</div>`, 'full')}
          ${F('烘焙日期 <em>*</em>', `<input type="date" name="roastDate" value="${v('roastDate')}">`, '', 'i-calendar')}
          ${F('购买日期', `<input type="date" name="purchased" value="${esc(b ? (b.purchased || '') : ymd(today()))}">`, '', 'i-calendar')}
          ${F('养豆天数 <em>*</em>', `<input type="number" name="restDays" min="0" max="365" step="1" placeholder="如 7" value="${v('restDays')}">`, '', 'i-sleep')}
          ${F('价格（元）', `<input type="number" name="price" min="0" step="0.01" value="${v('price')}">`, '', 'i-tag')}
          ${F('克重（克）', `<input type="number" name="weight" min="0" step="1" value="${v('weight')}">`)}
          ${F('克价', '<div class="ppg" id="ppgOut"></div>', '', 'i-tag')}
          ${F('购入平台', inText('platform', 'list="platformOpts" placeholder="在哪里买的"'), '', 'i-store')}
        </div>
      </div>
      <details class="more" ${hasExtra ? 'open' : ''}><summary>补充信息（庄园、处理站等）</summary>
        <div class="form-grid">
          ${F('庄园', `<input name="ex_estate" value="${exv('estate')}">`)}
          ${F('处理站', `<input name="ex_station" value="${exv('station')}">`)}
          ${F('品种', `<input name="ex_variety" value="${exv('variety')}">`)}
          ${F('海拔', `<input name="ex_altitude" value="${exv('altitude')}">`)}
          ${F('风味', `<input name="ex_flavor" value="${exv('flavor')}">`, 'full')}
          ${F('备注', `<textarea name="ex_notes" rows="2">${exv('notes')}</textarea>`, 'full')}
        </div>
      </details>
      <div class="sec"><b>我的评价（可以不填）</b>
        <div class="rate"><span class="picker" id="fPicker">${pickerHtml(state.formRating)}</span><button type="button" class="link" id="clearRate">清除评分</button></div>
        <textarea class="d-review" style="margin-top:8px" name="review" placeholder="喝完再写也来得及">${v('review')}</textarea>
      </div>
      <div class="f-actions">
        <span class="f-error" id="formError"></span>
        <button type="button" class="btn" data-x>取消</button>
        <button type="submit" class="btn pri">${b ? '保存修改' : '保存'}</button>
      </div>
      ${datalist('brandOpts', beans.map((x) => x.brand))}
      ${datalist('originOpts', beans.map((x) => x.origin).concat(ORIGIN_HINTS))}
      ${datalist('processOpts', beans.map((x) => x.process).concat(PROCESS_HINTS))}
      ${datalist('platformOpts', beans.map((x) => x.platform))}
    </form>`);
    setupUpload(dlg);
    ppgOut(dlg);
    dlg.onsubmit = async (e) => {
      e.preventDefault();
      const form = e.target;
      const g = (n) => form.elements[n].value.trim();
      const err = $('#formError', dlg);
      const payload = {
        id: b ? b.id : undefined,
        brand: g('brand'), name: g('name'), origin: g('origin'), region: g('region'),
        roast: state.formRoast, process: g('process'), image: state.formImage,
        roastDate: g('roastDate'), purchased: g('purchased'), restDays: g('restDays'),
        price: g('price'), weight: g('weight'), platform: g('platform'),
        rating: state.formRating, review: g('review'), finished: state.formFinished,
        extras: { estate: g('ex_estate'), station: g('ex_station'), variety: g('ex_variety'), altitude: g('ex_altitude'), flavor: g('ex_flavor'), notes: g('ex_notes') }
      };
      const bad = !payload.brand ? '品牌是必填项' : !payload.roastDate ? '烘焙日期是必填项' : (payload.restDays === '' || Number(payload.restDays) < 0) ? '养豆天数是必填项' : '';
      if (bad) { err.textContent = bad; return; }
      err.textContent = '';
      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true;
      try {
        await api('POST', '/api/beans', payload);
        closeModal(dlg);
        await refresh();
        toast(b ? '已经保存修改' : '已经记下这支豆子');
      } catch (ex) { err.textContent = ex.message; btn.disabled = false; }
    };
    dlg.oninput = (e) => { if (e.target.name === 'price' || e.target.name === 'weight') ppgOut(dlg); };
  }

  /* 饮用记录表单 */
  function openDrinkForm(opt) {
    const dlg = $('#drinkDlg');
    const d = opt.drink;
    const open = beans.filter((b) => statusOf(b) !== 'done' || (d && b.id === d.beanId));
    if (!open.length) return toast('先记一支豆子，再记喝了多少');
    const date = d ? d.date : (opt.date || ymd(today()));
    const beanId = d ? d.beanId : (opt.beanId || (open.length === 1 ? open[0].id : ''));
    show(dlg, `<form class="box narrow" id="drinkForm" novalidate>
      <button type="button" class="icon-btn x" data-x>${icon('i-close')}</button>
      <div class="f-head"><h2>${d ? '修改这一笔' : '今天喝点'}</h2></div>
      <div class="form-grid">
        ${F('哪支豆子 <em>*</em>', `<select name="beanId">${open.map((b) => `<option value="${esc(b.id)}" ${b.id === beanId ? 'selected' : ''}>${esc(beanLabel(b))}${b.weight != null ? '（剩 ' + fmtG(remaining(b)) + ' g）' : ''}</option>`).join('')}</select>`, 'full')}
        ${F('喝了多少克 <em>*</em>', `<input type="number" name="grams" min="0" step="0.1" placeholder="如 15" value="${d ? d.grams : ''}">`, '', 'i-cup')}
        ${F('日期 <em>*</em>', `<input type="date" name="date" value="${esc(date)}">`, '', 'i-calendar')}
      </div>
      <div class="f-actions"><span class="f-error" id="formError"></span>
        ${d ? '<button type="button" class="btn warn" id="delDrink">删除</button>' : ''}
        <button type="button" class="btn" data-x>取消</button>
        <button type="submit" class="btn pri">保存</button>
      </div>
    </form>`);
    dlg.onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target.elements;
      const payload = { id: d ? d.id : undefined, beanId: f.beanId.value, grams: f.grams.value, date: f.date.value };
      if (!payload.grams || Number(payload.grams) <= 0) { $('#formError', dlg).textContent = '克数要大于 0'; return; }
      try {
        await api('POST', '/api/drinks', payload);
        state.heatPick = payload.date;
        closeModal(dlg);
        await refresh();
        toast(d ? '已经保存修改' : '已经记下这一笔');
      } catch (ex) { $('#formError', dlg).textContent = ex.message; }
    };
    const del = $('#delDrink', dlg);
    if (del) del.onclick = async () => {
      if (!confirm('确定删除这一笔记录吗？')) return;
      await api('DELETE', '/api/drinks/' + d.id);
      state.heatPick = d.date;
      closeModal(dlg);
      await refresh();
    };
  }

  /* ---------- 冲煮法页 ---------- */
  function renderBrews() {
    const list = brews.slice().sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
    $('#brewGrid').innerHTML = list.map(brewCard).join('');
    $('#brewGrid').classList.toggle('hidden', !list.length);
    const e = $('#brewEmpty');
    e.classList.toggle('hidden', !!list.length);
    $('#brewCount').textContent = list.length ? '共 ' + list.length + ' 个配方' : '';
    if (list.length) return;
    e.innerHTML = `<svg viewBox="0 0 24 24" fill="#D9CDB8" style="width:76px;height:76px"><use href="#i-mascot"/></svg><p>还没有冲煮配方。记下第一个，下次照着做就行。</p><button type="button" class="btn pri" data-act="new-brew">${icon('i-plus')}新增配方</button>`;
  }
  function brewCard(w) {
    const color = phColor(w.name);
    const tile = (label, en, val) => `<div class="btile"><i><em>${en}</em>${label}</i><b>${val}</b></div>`;
    const sub = [w.dripper, w.steps.length ? w.steps.length + ' 步' : ''].filter(Boolean).join(' · ');
    return `<article class="card brew" data-brew="${esc(w.id)}" tabindex="0">
      <div class="bhead">
        <span class="bicon" style="background:${color}">${icon('i-dripper')}</span>
        <div class="bttl"><b>${esc(w.name)}</b><span>${esc(sub) || DASH}</span></div>
        ${w.brand ? `<span class="btag">${esc(w.brand)}</span>` : ''}
      </div>
      <div class="btiles">
        ${tile('粉量', 'DOSE', w.dose != null ? fmtG(w.dose) + ' g' : DASH)}
        ${tile('水温', 'TEMP', w.temp ? w.temp + '°C' : DASH)}
        ${tile('粉水比', 'RATIO', esc(w.ratio) || DASH)}
        ${tile('研磨', 'GRIND', esc(w.grind) || DASH)}
      </div>
      <div class="bfoot">${w.grinder ? `<i>${icon('i-grinder')}${esc(w.grinder)}</i>` : ''}${w.brand ? '' : `<i class="bnone">通用配方</i>`}</div>
    </article>`;
  }
  function openBrewDetail(id) {
    const w = brews.find((x) => x.id === id);
    if (!w) return;
    detailBrew = w;
    const kv = (label, val, ic) => (val ? `<div class="kv"><i>${ic ? icon(ic) : ''}${label}</i><span>${val}</span></div>` : '');
    const steps = (w.steps || []).map((s, i) => `<li><b>${i + 1}</b><span>${esc(s)}</span></li>`).join('');
    show($('#brewDlg'), `<div class="box narrow">
      <button type="button" class="icon-btn x" data-x title="关闭">${icon('i-close')}</button>
      <div class="f-head"><h2>${esc(w.name)}</h2><p>${esc([w.dripper, w.brand].filter(Boolean).join(' · ')) || '冲煮配方'}</p></div>
      <div class="d-grid">
        ${kv('豆子克重', w.dose != null ? fmtG(w.dose) + ' g' : '', 'i-bean')}
        ${kv('水温', w.temp ? w.temp + ' °C' : '', 'i-temp')}
        ${kv('粉水比', esc(w.ratio), 'i-cup')}
        ${kv('研磨度', esc(w.grind), 'i-grinder')}
        ${kv('磨豆机', esc(w.grinder), 'i-grinder')}
        ${kv('滤杯', esc(w.dripper), 'i-dripper')}
        ${kv('特定品牌', esc(w.brand), 'i-store')}
      </div>
      ${steps ? `<div class="sec"><b>冲煮步骤</b><ol class="steps">${steps}</ol></div>` : '<div class="day-empty" style="margin-top:14px">还没有写步骤。</div>'}
      <div class="d-actions">
        <button type="button" class="btn" data-act="edit">${icon('i-edit')}编辑</button>
        <button type="button" class="btn warn" data-act="delete">${icon('i-trash')}删除</button>
      </div>
    </div>`);
  }
  function openBrewForm(w) {
    const dlg = $('#brewDlg');
    const v = (k) => esc(w ? (w[k] == null ? '' : w[k]) : '');
    show(dlg, `<form class="box narrow" id="brewForm" novalidate>
      <button type="button" class="icon-btn x" data-x>${icon('i-close')}</button>
      <div class="f-head"><h2>${w ? '编辑配方' : '新增冲煮配方'}</h2><p>只有名字必填，其他按需填。</p></div>
      <div class="form-grid">
        ${F('名字 <em>*</em>', `<input name="name" placeholder="如 V60 三段式" value="${v('name')}">`, 'full', 'i-kettle')}
        ${F('豆子克重（克）', `<input type="number" name="dose" min="0" step="0.1" placeholder="如 15" value="${v('dose')}">`, '', 'i-bean')}
        ${F('水温（°C）', `<input name="temp" placeholder="如 92 或 90–95" value="${v('temp')}">`, '', 'i-temp')}
        ${F('粉水比', `<input name="ratio" placeholder="如 1:15" value="${v('ratio')}">`, '', 'i-cup')}
        ${F('研磨度', `<input name="grind" placeholder="如 24 格 / 中细" value="${v('grind')}">`, '', 'i-grinder')}
        ${F('磨豆机', `<input name="grinder" list="grinderOpts" placeholder="如 C40" value="${v('grinder')}">`, '', 'i-grinder')}
        ${F('滤杯', `<input name="dripper" list="dripperOpts" placeholder="如 V60" value="${v('dripper')}">`, '', 'i-dripper')}
        ${F('特定品牌（选填）', `<input name="brand" list="brewBrandOpts" placeholder="某个品牌或某支豆子推荐的参数就填它" value="${v('brand')}">`, 'full', 'i-store')}
        ${F('冲煮步骤', `<textarea name="steps" rows="6" placeholder="一行一步，按顺序写：&#10;注水 45 g 闷蒸 30 秒&#10;绕大圈注水至 150 g">${esc(w && w.steps ? w.steps.join('\n') : '')}</textarea>`, 'full')}
      </div>
      <div class="f-actions"><span class="f-error" id="formError"></span>
        <button type="button" class="btn" data-x>取消</button>
        <button type="submit" class="btn pri">保存</button>
      </div>
      ${datalist('grinderOpts', brews.map((x) => x.grinder))}
      ${datalist('dripperOpts', brews.map((x) => x.dripper).concat(['V60', 'Kalita 波浪', 'Origami', '爱乐压', '聪明杯', '法压壶']))}
      ${datalist('brewBrandOpts', brews.map((x) => x.brand).concat(beans.map((x) => x.brand)))}
    </form>`);
    dlg.onsubmit = async (e) => {
      e.preventDefault();
      const form = e.target;
      const g = (n) => form.elements[n].value.trim();
      const name = g('name');
      if (!name) { $('#formError', dlg).textContent = '名字是必填项'; return; }
      const payload = {
        id: w ? w.id : undefined,
        name, dose: g('dose'), temp: g('temp'), ratio: g('ratio'),
        grind: g('grind'), grinder: g('grinder'), dripper: g('dripper'), brand: g('brand'),
        steps: form.elements.steps.value.split('\n').map((s) => s.trim()).filter(Boolean)
      };
      const btn = form.querySelector('[type="submit"]');
      btn.disabled = true;
      try {
        await api('POST', '/api/brews', payload);
        closeModal(dlg);
        await refresh();
        toast(w ? '已经保存修改' : '已经记下这个配方');
      } catch (ex) { $('#formError', dlg).textContent = ex.message; btn.disabled = false; }
    };
  }

  /* ---------- 全局事件 ---------- */
  function switchView(v) {
    state.view = v;
    document.querySelectorAll('.nav-item').forEach((n) => n.classList.toggle('on', n.dataset.view === v));
    $('#view-beans').classList.toggle('hidden', v !== 'beans');
    $('#view-brews').classList.toggle('hidden', v !== 'brews');
    $('#view-heat').classList.toggle('hidden', v !== 'heat');
  }
  $('#addBeanBtn').addEventListener('click', () => openForm(null));
  $('#addDrinkBtn').addEventListener('click', () => openDrinkForm({}));
  $('#addBrewBtn').addEventListener('click', () => openBrewForm(null));
  document.querySelectorAll('.nav-item').forEach((n) => n.addEventListener('click', () => switchView(n.dataset.view)));

  $('#filters').addEventListener('click', (e) => {
    const chip = e.target.closest('.chip[data-k]');
    if (chip) { const s = state.f[chip.dataset.k]; if (s.has(chip.dataset.v)) s.delete(chip.dataset.v); else s.add(chip.dataset.v); renderBeans(); return; }
    const btn = e.target.closest('.ms-btn');
    if (btn) { const ms = btn.parentElement, was = ms.classList.contains('open'); document.querySelectorAll('.mselect.open').forEach((m) => m.classList.remove('open')); ms.classList.toggle('open', !was); return; }
    if (e.target.closest('[data-clear]')) { Object.keys(state.f).forEach((k) => state.f[k].clear()); renderBeans(); }
  });
  $('#filters').addEventListener('change', (e) => {
    const box = e.target.closest('.ms-panel input');
    if (!box) return;
    const ms = box.closest('.mselect');
    const s = state.f[ms.dataset.key];
    if (box.checked) s.add(box.value); else s.delete(box.value);
    renderBeans();
    const again = document.querySelector('.mselect[data-key="' + ms.dataset.key + '"]');
    if (again) again.classList.add('open');
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.mselect')) document.querySelectorAll('.mselect.open').forEach((m) => m.classList.remove('open')); });
  $('#lightbox').addEventListener('click', () => { $('#lightbox').close(); });
  $('#sort').addEventListener('click', (e) => { const b = e.target.closest('[data-sort]'); if (b) { state.sort = b.dataset.sort; renderBeans(); } });
  const stickyBar = $('.sticky-bar');
  if (stickyBar && 'IntersectionObserver' in window) {
    const sen = document.createElement('i');
    sen.style.cssText = 'display:block;height:0;';
    stickyBar.parentNode.insertBefore(sen, stickyBar);
    new IntersectionObserver((es) => { stickyBar.classList.toggle('stuck', !es[0].isIntersecting); }).observe(sen);
  }
  $('#empty').addEventListener('click', (e) => {
    if (e.target.closest('[data-act="new-bean"]')) openForm(null);
    if (e.target.closest('[data-act="show-all"]')) { Object.keys(state.f).forEach((k) => state.f[k].clear()); renderBeans(); }
  });
  $('#grid').addEventListener('click', (e) => { const c = e.target.closest('.card'); if (c) openDetail(c.dataset.id); });
  $('#grid').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const c = e.target.closest('.card'); if (c) openDetail(c.dataset.id); } });

  $('#brewGrid').addEventListener('click', (e) => { const c = e.target.closest('.card'); if (c) openBrewDetail(c.dataset.brew); });
  $('#brewGrid').addEventListener('keydown', (e) => { if (e.key === 'Enter') { const c = e.target.closest('.card'); if (c) openBrewDetail(c.dataset.brew); } });
  $('#brewEmpty').addEventListener('click', (e) => { if (e.target.closest('[data-act="new-brew"]')) openBrewForm(null); });
  $('#brewDlg').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn || !detailBrew) return;
    const act = btn.dataset.act;
    if (act === 'edit') { closeModal($('#brewDlg')); openBrewForm(detailBrew); return; }
    if (act === 'delete') {
      if (!confirm('删除这个配方？删除后找不回来。')) return;
      try { await api('DELETE', '/api/brews/' + detailBrew.id); closeModal($('#brewDlg')); await refresh(); toast('已经删除'); }
      catch (err) { toast(err.message); }
    }
  });

  $('#heatPrev').addEventListener('click', () => { state.heatOffset++; pickInYear(); renderHeat(); });
  $('#heatNext').addEventListener('click', () => { if (state.heatOffset > 0) { state.heatOffset--; pickInYear(); renderHeat(); } });
  function pickInYear() {
    const year = today().getFullYear() - state.heatOffset;
    const end = new Date(year, 11, 31);
    const key = ymd(today() < end ? today() : end);
    if (state.heatPick.slice(0, 4) !== String(year)) state.heatPick = key;
  }
  $('#heat').addEventListener('click', (e) => { const c = e.target.closest('i[data-date]'); if (c) { state.heatPick = c.dataset.date; renderHeat(); } });
  $('#day').addEventListener('click', async (e) => {
    const add = e.target.closest('[data-add-drink]');
    if (add) return openDrinkForm({ date: add.dataset.addDrink });
    const ed = e.target.closest('[data-edit-drink]');
    if (ed) return openDrinkForm({ drink: drinks.find((x) => x.id === ed.dataset.editDrink) });
    const del = e.target.closest('[data-del-drink]');
    if (del) {
      if (!confirm('确定删除这一笔记录吗？')) return;
      await api('DELETE', '/api/drinks/' + del.dataset.delDrink);
      await refresh();
    }
  });

  $('#beanDlg').addEventListener('click', async (e) => {
    const dlg = $('#beanDlg');
    const pic = e.target.closest('.d-pic img');
    if (pic) { $('#lightbox').showModal(); $('img', $('#lightbox')).src = pic.src; return; }
    const rb = e.target.closest('#roastSeg button');
    if (rb) { state.formRoast = rb.dataset.roast; $('#roastSeg', dlg).querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === rb)); return; }
    if (e.target.closest('#clearRate')) { state.formRating = 0; setPicker($('#fPicker', dlg), 0); return; }
    const st = e.target.closest('#fPicker button[data-r]');
    if (st) { const r = Number(st.dataset.r); state.formRating = r === state.formRating ? 0 : r; setPicker($('#fPicker', dlg), state.formRating); return; }
    const btn = e.target.closest('[data-act]');
    const cur = detailBean;
    if (!btn || !cur) return;
    const act = btn.dataset.act;
    if (act === 'edit-left') { $('#beanDlg .d-note').outerHTML = leftFormHtml(cur); $('#leftInput').focus(); return; }
    if (act === 'cancel-left') { openDetail(cur.id); return; }
    if (act === 'reset-left' || act === 'save-left') {
      const g = act === 'save-left' ? num($('#leftInput').value) : null;
      if (act === 'save-left' && (g == null || g < 0)) return toast('请输入 0 或更大的克数');
      const adj = act === 'reset-left' ? 0 : (cur.weight == null ? 0 : cur.weight - consumed(cur) - g);
      try {
        const nb = (await api('PUT', '/api/beans/' + cur.id, { consumedAdj: Math.round(adj * 10) / 10 })).bean;
        const i = beans.findIndex((x) => x.id === nb.id);
        if (i >= 0) beans[i] = nb;
        lastRaw = JSON.stringify({ beans, drinks, brews });
        render();
        openDetail(nb.id);
        toast(act === 'save-left' ? '已经更新剩余克数' : '已经恢复按饮用记录计算');
      } catch (err) { toast(err.message); }
      return;
    }
    if (act === 'edit') { closeModal($('#beanDlg')); openForm(cur); return; }
    if (act === 'drink') { closeModal($('#beanDlg')); openDrinkForm({ beanId: cur.id }); return; }
    if (act === 'finish') {
      try { await api('PUT', '/api/beans/' + cur.id, { finished: !cur.finished }); closeModal($('#beanDlg')); await refresh(); toast(cur.finished ? '已经恢复为在库' : '已经标记为喝完了'); }
      catch (err) { toast(err.message); }
      return;
    }
    if (act === 'delete') {
      if (!confirm('删除这支豆子，它的饮用记录也会一起删除。确定吗？')) return;
      try { await api('DELETE', '/api/beans/' + cur.id); closeModal($('#beanDlg')); await refresh(); toast('已经删除'); }
      catch (err) { toast(err.message); }
    }
  });

  $('#beanDlg').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'leftInput') { e.preventDefault(); const b = $('#beanDlg [data-act="save-left"]'); if (b) b.click(); }
  });

  load().then(() => { if (location.hash === '#heat') switchView('heat'); if (location.hash === '#brews') switchView('brews'); }).catch((e) => toast('读取数据失败：' + e.message));
})();
