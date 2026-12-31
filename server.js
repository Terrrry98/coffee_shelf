'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');
const UPLOAD_DIR = path.join(ROOT, 'uploads');
const INBOX_DIR = path.join(ROOT, 'inbox');
const BEANS_FILE = path.join(DATA_DIR, 'beans.json');
const DRINKS_FILE = path.join(DATA_DIR, 'drinks.json');
const BREWS_FILE = path.join(DATA_DIR, 'brews.json');
const PORT = Number(process.env.PORT || 5178);
const HOST = '127.0.0.1';
const ROASTS = ['浅烘', '中浅烘', '中烘', '中深烘', '深烘'];

for (const d of [DATA_DIR, UPLOAD_DIR, INBOX_DIR]) fs.mkdirSync(d, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

function readJson(file) {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(v) ? v : [];
  } catch (e) {
    return [];
  }
}

function writeJson(file, arr) {
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(arr, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}

function readBody(req, limit = 30 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('请求内容过大')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

const str = (v) => (v == null ? '' : String(v)).trim();
function num(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
const newId = (p) => p + '_' + Date.now().toString(36) + crypto.randomBytes(3).toString('hex');
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function normalizeBean(input, prev) {
  const x = Object.assign({}, prev || {}, input || {});
  const ex = Object.assign({}, (prev && prev.extras) || {}, (input && input.extras) || {});
  const rating = num(x.rating) || 0;
  return {
    id: (prev && prev.id) || x.id || newId('b'),
    brand: str(x.brand),
    name: str(x.name),
    origin: str(x.origin),
    region: str(x.region),
    roast: str(x.roast),
    process: str(x.process),
    image: str(x.image),
    roastDate: str(x.roastDate),
    purchased: str(x.purchased) || ((prev && prev.purchased) || (!prev ? new Date().toISOString().slice(0, 10) : '')),
    restDays: num(x.restDays),
    brewMethod: str(x.brewMethod),
    price: num(x.price),
    weight: num(x.weight),
    platform: str(x.platform),
    rating: Math.max(0, Math.min(5, Math.round(rating * 2) / 2)),
    review: str(x.review),
    extras: {
      estate: str(ex.estate),
      station: str(ex.station),
      variety: str(ex.variety),
      altitude: str(ex.altitude),
      flavor: str(ex.flavor),
      notes: str(ex.notes)
    },
    finished: !!(x.finished),
    consumedAdj: num(x.consumedAdj) || 0,
    createdAt: (prev && prev.createdAt) || x.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

function validateBean(b) {
  if (!b.brand) return '品牌是必填项';
  if (!DATE_RE.test(b.roastDate)) return '烘焙日期是必填项';
  if (b.restDays == null || b.restDays < 0) return '养豆天数是必填项';
  return null;
}

function normalizeDrink(input, prev) {
  const x = Object.assign({}, prev || {}, input || {});
  return {
    id: (prev && prev.id) || x.id || newId('d'),
    beanId: str(x.beanId),
    date: str(x.date),
    grams: num(x.grams),
    createdAt: (prev && prev.createdAt) || new Date().toISOString()
  };
}

function validateDrink(d, beans) {
  if (!beans.some((b) => b.id === d.beanId)) return '请选择一支豆子';
  if (!DATE_RE.test(d.date)) return '请选择日期';
  if (d.grams == null || d.grams <= 0) return '克数要大于 0';
  return null;
}

function normalizeBrew(input, prev) {
  const x = Object.assign({}, prev || {}, input || {});
  return {
    id: (prev && prev.id) || x.id || newId('w'),
    name: str(x.name),
    dose: num(x.dose),
    temp: num(x.temp) != null ? num(x.temp) : str(x.temp),
    ratio: str(x.ratio),
    grind: str(x.grind),
    grinder: str(x.grinder),
    dripper: str(x.dripper),
    brand: str(x.brand),
    steps: Array.isArray(x.steps) ? x.steps.map(str).filter(Boolean) : (str(x.steps) ? str(x.steps).split('\n').map(str).filter(Boolean) : []),
    createdAt: (prev && prev.createdAt) || x.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };
}

function validateBrew(b) {
  if (!b.name) return '名字是必填项';
  return null;
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const p = decodeURIComponent(url.pathname);

  try {
    if (p === '/api/data' && req.method === 'GET') {
      return json(res, 200, { beans: readJson(BEANS_FILE), drinks: readJson(DRINKS_FILE), brews: readJson(BREWS_FILE) });
    }

    if (p === '/api/beans' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const beans = readJson(BEANS_FILE);
      const idx = beans.findIndex((b) => b.id === body.id);
      const bean = normalizeBean(body, idx >= 0 ? beans[idx] : null);
      const err = validateBean(bean);
      if (err) return json(res, 400, { error: err });
      if (idx >= 0) beans[idx] = bean; else beans.push(bean);
      writeJson(BEANS_FILE, beans);
      return json(res, 200, { bean });
    }

    const mb = /^\/api\/beans\/([\w-]+)$/.exec(p);
    if (mb && req.method === 'PUT') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const beans = readJson(BEANS_FILE);
      const idx = beans.findIndex((b) => b.id === mb[1]);
      if (idx < 0) return json(res, 404, { error: '没有这支豆子' });
      const bean = normalizeBean(body, beans[idx]);
      const err = validateBean(bean);
      if (err) return json(res, 400, { error: err });
      beans[idx] = bean;
      writeJson(BEANS_FILE, beans);
      return json(res, 200, { bean });
    }
    if (mb && req.method === 'DELETE') {
      const beans = readJson(BEANS_FILE);
      const idx = beans.findIndex((b) => b.id === mb[1]);
      if (idx < 0) return json(res, 404, { error: '没有这支豆子' });
      beans.splice(idx, 1);
      writeJson(BEANS_FILE, beans);
      writeJson(DRINKS_FILE, readJson(DRINKS_FILE).filter((d) => d.beanId !== mb[1]));
      return json(res, 200, { ok: true });
    }

    if (p === '/api/drinks' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const drinks = readJson(DRINKS_FILE);
      const idx = drinks.findIndex((d) => d.id === body.id);
      const drink = normalizeDrink(body, idx >= 0 ? drinks[idx] : null);
      const err = validateDrink(drink, readJson(BEANS_FILE));
      if (err) return json(res, 400, { error: err });
      if (idx >= 0) drinks[idx] = drink; else drinks.push(drink);
      writeJson(DRINKS_FILE, drinks);
      return json(res, 200, { drink });
    }

    const md = /^\/api\/drinks\/([\w-]+)$/.exec(p);
    if (md && md[1] === 'batch' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const beans = readJson(BEANS_FILE);
      const list = Array.isArray(body) ? body : (body.drinks || []);
      const drinks = readJson(DRINKS_FILE);
      const out = [];
      for (const item of list) {
        const d = normalizeDrink(item);
        const err = validateDrink(d, beans);
        if (err) return json(res, 400, { error: err });
        drinks.push(d);
        out.push(d);
      }
      writeJson(DRINKS_FILE, drinks);
      return json(res, 200, { drinks: out });
    }
    if (md && req.method === 'PUT') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const drinks = readJson(DRINKS_FILE);
      const idx = drinks.findIndex((d) => d.id === md[1]);
      if (idx < 0) return json(res, 404, { error: '没有这笔记录' });
      const drink = normalizeDrink(body, drinks[idx]);
      const err = validateDrink(drink, readJson(BEANS_FILE));
      if (err) return json(res, 400, { error: err });
      drinks[idx] = drink;
      writeJson(DRINKS_FILE, drinks);
      return json(res, 200, { drink });
    }
    if (md && req.method === 'DELETE') {
      const drinks = readJson(DRINKS_FILE);
      const idx = drinks.findIndex((d) => d.id === md[1]);
      if (idx < 0) return json(res, 404, { error: '没有这笔记录' });
      drinks.splice(idx, 1);
      writeJson(DRINKS_FILE, drinks);
      return json(res, 200, { ok: true });
    }

    if (p === '/api/brews' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const brews = readJson(BREWS_FILE);
      const idx = brews.findIndex((b) => b.id === body.id);
      const brew = normalizeBrew(body, idx >= 0 ? brews[idx] : null);
      const err = validateBrew(brew);
      if (err) return json(res, 400, { error: err });
      if (idx >= 0) brews[idx] = brew; else brews.push(brew);
      writeJson(BREWS_FILE, brews);
      return json(res, 200, { brew });
    }

    const mw = /^\/api\/brews\/([\w-]+)$/.exec(p);
    if (mw && req.method === 'PUT') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const brews = readJson(BREWS_FILE);
      const idx = brews.findIndex((b) => b.id === mw[1]);
      if (idx < 0) return json(res, 404, { error: '没有这个配方' });
      const brew = normalizeBrew(body, brews[idx]);
      const err = validateBrew(brew);
      if (err) return json(res, 400, { error: err });
      brews[idx] = brew;
      writeJson(BREWS_FILE, brews);
      return json(res, 200, { brew });
    }
    if (mw && req.method === 'DELETE') {
      const brews = readJson(BREWS_FILE);
      const idx = brews.findIndex((b) => b.id === mw[1]);
      if (idx < 0) return json(res, 404, { error: '没有这个配方' });
      brews.splice(idx, 1);
      writeJson(BREWS_FILE, brews);
      return json(res, 200, { ok: true });
    }

    if (p === '/api/upload' && req.method === 'POST') {
      const body = JSON.parse((await readBody(req)) || '{}');
      const m = /^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/i.exec(body.dataUrl || '');
      if (!m) return json(res, 400, { error: '图片格式不支持' });
      const ext = /^jpe?g$/i.test(m[1]) ? 'jpg' : m[1].toLowerCase();
      const name = newId('img') + '.' + ext;
      fs.writeFileSync(path.join(UPLOAD_DIR, name), Buffer.from(m[2], 'base64'));
      return json(res, 200, { url: '/uploads/' + name });
    }

    if (p.startsWith('/api/')) return json(res, 404, { error: '未知接口' });

    let file;
    if (p.startsWith('/uploads/')) {
      file = path.join(UPLOAD_DIR, path.basename(p));
    } else {
      file = path.join(PUBLIC_DIR, p === '/' ? 'index.html' : p.replace(/^\/+/, ''));
      if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('forbidden'); }
    }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Not found'); }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store'
      });
      res.end(buf);
    });
  } catch (err) {
    json(res, 500, { error: String(err && err.message ? err.message : err) });
  }
});

function openBrowser() {
  if (process.env.NO_OPEN) return;
  const target = 'http://localhost:' + PORT;
  try {
    if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', target], { stdio: 'ignore', detached: true }).unref();
    else if (process.platform === 'darwin') spawn('open', [target], { stdio: 'ignore', detached: true }).unref();
    else spawn('xdg-open', [target], { stdio: 'ignore', detached: true }).unref();
  } catch (e) { /* ignore */ }
}

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.log('咖啡架已经在运行了，直接打开页面。');
    openBrowser();
    setTimeout(() => process.exit(0), 300);
  } else {
    console.error(err);
    process.exit(1);
  }
});

server.listen(PORT, HOST, () => {
  console.log('咖啡架已启动: http://localhost:' + PORT + '   (关闭这个窗口即可停止)');
  openBrowser();
});
