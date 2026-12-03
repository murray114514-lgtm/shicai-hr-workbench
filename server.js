'use strict';

/**
 * 拾才 · 私人招聘工作台
 * 零依赖本地服务：静态页面 + 本机 JSON 持久化 + 简历附件存储。
 * 仅监听 127.0.0.1，不向局域网或互联网暴露。
 */

const http = require('http');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const DATA_DIR = path.join(ROOT, 'data');

function configuredPath(value, fallback) {
  if (!value || typeof value !== 'string') return fallback;
  return path.isAbsolute(value) ? value : path.resolve(ROOT, value);
}

// 可选配置文件：复制 storage.config.example.json 为 storage.config.json 后修改。
// 也可以通过环境变量 SHICAI_HR_ROOT / SHICAI_RESUME_DIR / SHICAI_BACKUP_DIR 覆盖。
let storageConfig = {};
try {
  const configFile = path.join(ROOT, 'storage.config.json');
  if (fs.existsSync(configFile)) {
    storageConfig = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    if (!storageConfig || typeof storageConfig !== 'object') storageConfig = {};
  }
} catch (err) {
  console.warn('[storage] storage.config.json 读取失败，使用默认存储位置：', err.message);
  storageConfig = {};
}

const HR_ROOT =
  process.env.SHICAI_HR_ROOT ||
  configuredPath(storageConfig.storageRoot, path.join(DATA_DIR, 'storage'));
const FILES_DIR =
  process.env.SHICAI_RESUME_DIR ||
  configuredPath(storageConfig.resumeDir, path.join(HR_ROOT, '简历附件'));
const BACKUP_DIR =
  process.env.SHICAI_BACKUP_DIR ||
  configuredPath(storageConfig.backupDir, path.join(HR_ROOT, '自动备份'));
const LEGACY_FILES_DIR = path.join(DATA_DIR, 'files');
const LEGACY_BACKUP_DIR = path.join(DATA_DIR, 'backups');
const STATE_FILE = path.join(DATA_DIR, 'workspace.json');
const DEFAULT_PORT = Number(process.env.PORT) || 4317;
const SHOULD_OPEN = !process.argv.includes('--no-open') && process.env.NO_OPEN !== '1';
const MAX_JSON_BODY = 12 * 1024 * 1024;
const MAX_FILE_BODY = 15 * 1024 * 1024;
const KEEP_BACKUPS = 30;
const BACKUP_INTERVAL_MS = 30 * 60 * 1000;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain; charset=utf-8',
};

let lastBackupAt = 0;
let currentPort = DEFAULT_PORT;

function ensureDirs() {
  for (const dir of [DATA_DIR, FILES_DIR, BACKUP_DIR]) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

/**
 * 兼容旧版本：把 data/files 与 data/backups 中的文件迁移到当前存储目录。
 * 已存在同名目标文件时保留原文件，避免覆盖。
 */
async function migrateLegacyStorage() {
  const pairs = [
    [LEGACY_FILES_DIR, FILES_DIR],
    [LEGACY_BACKUP_DIR, BACKUP_DIR],
  ];
  let moved = 0;
  for (const [sourceDir, targetDir] of pairs) {
    let entries;
    try {
      entries = await fsp.readdir(sourceDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const source = path.join(sourceDir, entry.name);
      const target = path.join(targetDir, entry.name);
      try {
        await fsp.copyFile(source, target, fs.constants.COPYFILE_EXCL);
        await fsp.unlink(source);
        moved += 1;
      } catch (err) {
        if (err.code === 'EEXIST') {
          console.warn(`[storage] 目标已存在，未覆盖：${target}`);
        } else {
          console.warn(`[storage] 迁移失败：${source} -> ${target}（${err.message}）`);
        }
      }
    }
  }
  if (moved) console.log(`  已迁移 ${moved} 个旧文件到 D:\\hr`);
}

function json(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(Object.assign(new Error('请求内容过大'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function safeString(value, fallback = '') {
  return typeof value === 'string' ? value : fallback;
}

function timestampName(prefix = 'workspace') {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${prefix}-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${crypto.randomBytes(2).toString('hex')}.json`;
}

async function atomicWrite(file, data) {
  const temp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(temp, data, 'utf8');
  await fsp.rename(temp, file);
}

async function createBackup(reason = 'auto') {
  try {
    await fsp.access(STATE_FILE);
  } catch {
    return null;
  }
  const file = path.join(BACKUP_DIR, timestampName(`workspace-${reason}`));
  await fsp.copyFile(STATE_FILE, file);
  lastBackupAt = Date.now();
  await pruneBackups();
  return path.basename(file);
}

async function pruneBackups() {
  const entries = await fsp.readdir(BACKUP_DIR).catch(() => []);
  const files = [];
  for (const name of entries) {
    if (!name.endsWith('.json')) continue;
    const stat = await fsp.stat(path.join(BACKUP_DIR, name)).catch(() => null);
    if (stat) files.push({ name, mtime: stat.mtimeMs });
  }
  files.sort((a, b) => b.mtime - a.mtime);
  await Promise.all(
    files.slice(KEEP_BACKUPS).map((f) =>
      fsp.unlink(path.join(BACKUP_DIR, f.name)).catch(() => {})
    )
  );
}

async function maybeAutoBackup() {
  if (Date.now() - lastBackupAt < BACKUP_INTERVAL_MS) return;
  try {
    await createBackup('auto');
  } catch (err) {
    console.warn('[backup] 自动备份失败：', err.message);
  }
}

async function listBackups() {
  const entries = await fsp.readdir(BACKUP_DIR).catch(() => []);
  const result = [];
  for (const name of entries) {
    if (!/^workspace-[a-zA-Z0-9-]+\.json$/.test(name)) continue;
    const file = path.join(BACKUP_DIR, name);
    const stat = await fsp.stat(file).catch(() => null);
    if (!stat) continue;
    result.push({
      name,
      size: stat.size,
      at: stat.mtime.toISOString(),
      reason: name.includes('-manual-') ? '手动备份' : '自动备份',
    });
  }
  return result.sort((a, b) => new Date(b.at) - new Date(a.at));
}

function safeFileName(name) {
  const base = path.basename(String(name || '附件')).replace(/[\u0000-\u001f<>:"/\\|?*]/g, '_');
  return base.slice(0, 160) || '附件';
}

async function handleApi(req, res, url) {
  const pathname = url.pathname;

  if (pathname === '/api/health' && req.method === 'GET') {
    return json(res, 200, {
      ok: true,
      app: 'shicai-hr-workbench',
      version: '1.0.0',
      port: currentPort,
      storage: { resumes: FILES_DIR, backups: BACKUP_DIR },
      time: new Date().toISOString(),
    });
  }

  if (pathname === '/api/state') {
    if (req.method === 'GET') {
      try {
        const raw = await fsp.readFile(STATE_FILE, 'utf8');
        const state = JSON.parse(raw);
        const stat = await fsp.stat(STATE_FILE);
        return json(res, 200, { exists: true, state, savedAt: stat.mtime.toISOString() });
      } catch (err) {
        if (err.code === 'ENOENT') return json(res, 200, { exists: false, state: null });
        console.error('[state] 读取失败：', err);
        return json(res, 500, { error: '工作台数据读取失败，请检查 data/workspace.json。' });
      }
    }

    if (req.method === 'PUT') {
      try {
        const body = await readBody(req, MAX_JSON_BODY);
        const payload = JSON.parse(body.toString('utf8'));
        const state = payload && payload.state ? payload.state : payload;
        if (!state || typeof state !== 'object' || !Array.isArray(state.jobs) || !Array.isArray(state.candidates)) {
          return json(res, 400, { error: '数据结构不完整，未保存。' });
        }
        await maybeAutoBackup();
        state.meta = state.meta && typeof state.meta === 'object' ? state.meta : {};
        state.meta.savedAt = new Date().toISOString();
        await atomicWrite(STATE_FILE, JSON.stringify(state, null, 2));
        return json(res, 200, { ok: true, savedAt: state.meta.savedAt });
      } catch (err) {
        console.error('[state] 保存失败：', err);
        return json(res, err.status || 500, { error: err.status === 413 ? '数据过大，未保存。' : '保存失败，请稍后重试。' });
      }
    }
    return json(res, 405, { error: 'Method not allowed' });
  }

  if (pathname === '/api/backups') {
    if (req.method === 'GET') {
      return json(res, 200, { backups: await listBackups() });
    }
    if (req.method === 'POST') {
      await readBody(req, 1024).catch(() => {});
      const name = await createBackup('manual');
      return json(res, 200, { ok: true, name, backups: await listBackups() });
    }
    return json(res, 405, { error: 'Method not allowed' });
  }

  const restoreMatch = pathname.match(/^\/api\/backups\/([^/]+)\/restore$/);
  if (restoreMatch && req.method === 'POST') {
    const name = decodeURIComponent(restoreMatch[1]);
    if (!/^workspace-[a-zA-Z0-9-]+\.json$/.test(name)) {
      return json(res, 400, { error: '备份文件无效。' });
    }
    const file = path.join(BACKUP_DIR, name);
    try {
      const raw = await fsp.readFile(file, 'utf8');
      const state = JSON.parse(raw);
      if (!state || !Array.isArray(state.jobs) || !Array.isArray(state.candidates)) {
        return json(res, 400, { error: '该备份数据不完整，无法恢复。' });
      }
      await createBackup('before-restore');
      await atomicWrite(STATE_FILE, JSON.stringify(state, null, 2));
      return json(res, 200, { ok: true, state });
    } catch (err) {
      return json(res, 404, { error: '未找到该备份。' });
    }
  }

  if (pathname === '/api/files' && req.method === 'POST') {
    try {
      const body = await readBody(req, MAX_FILE_BODY);
      if (!body.length) return json(res, 400, { error: '文件为空。' });
      let originalName = '附件';
      try {
        originalName = decodeURIComponent(safeString(req.headers['x-file-name'], '附件'));
      } catch {
        originalName = safeString(req.headers['x-file-name'], '附件');
      }
      originalName = safeFileName(originalName);
      const ext = path.extname(originalName).toLowerCase().slice(0, 12);
      const storedName = `${crypto.randomUUID()}${ext}`;
      await fsp.writeFile(path.join(FILES_DIR, storedName), body);
      return json(res, 201, {
        id: crypto.randomUUID(),
        name: originalName,
        storedName,
        type: safeString(req.headers['content-type'], 'application/octet-stream'),
        size: body.length,
        url: `/api/files/${encodeURIComponent(storedName)}?name=${encodeURIComponent(originalName)}`,
        uploadedAt: new Date().toISOString(),
      });
    } catch (err) {
      console.error('[file] 上传失败：', err);
      return json(res, err.status || 500, { error: err.status === 413 ? '文件超过 15MB 限制。' : '文件上传失败。' });
    }
  }

  const fileMatch = pathname.match(/^\/api\/files\/([a-zA-Z0-9-]+\.[a-zA-Z0-9]{1,12})$/);
  if (fileMatch) {
    const storedName = fileMatch[1];
    const file = path.join(FILES_DIR, storedName);
    try {
      const stat = await fsp.stat(file);
      if (req.method === 'GET') {
        const ext = path.extname(storedName).toLowerCase();
        const download = url.searchParams.get('download') === '1';
        let displayName = safeString(url.searchParams.get('name'), storedName);
        if (displayName === storedName) displayName = `${path.basename(storedName, ext)}${ext}`;
        displayName = safeFileName(displayName);
        res.writeHead(200, {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Content-Length': stat.size,
          'Content-Disposition': `${download || ext !== '.pdf' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(displayName)}`,
          'Cache-Control': 'private, max-age=3600',
          'X-Content-Type-Options': 'nosniff',
        });
        if (req.method === 'HEAD') return res.end();
        return fs.createReadStream(file).pipe(res);
      }
      if (req.method === 'DELETE') {
        await fsp.unlink(file);
        return json(res, 200, { ok: true });
      }
    } catch {
      return json(res, 404, { error: '文件不存在。' });
    }
  }

  return json(res, 404, { error: '接口不存在。' });
}

async function serveStatic(req, res, url) {
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return sendError(res, 400);
  }
  if (pathname === '/') pathname = '/index.html';
  const filePath = path.resolve(PUBLIC_DIR, `.${pathname}`);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) return sendError(res, 403);

  try {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile()) return sendError(res, 404);
    const ext = path.extname(filePath).toLowerCase();
    const isAsset = ext !== '.html';
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': isAsset ? 'no-cache' : 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy': [
        "default-src 'self'",
        "img-src 'self' data: blob:",
        "style-src 'self' 'unsafe-inline'",
        "script-src 'self'",
        "font-src 'self' data:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
      ].join('; '),
    });
    if (req.method === 'HEAD') return res.end();
    return fs.createReadStream(filePath).pipe(res);
  } catch {
    return sendError(res, 404);
  }
}

function sendError(res, status) {
  const msg = status === 404 ? '页面不存在' : status === 403 ? '禁止访问' : '请求无效';
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(msg);
}

function hostAllowed(req) {
  const host = safeString(req.headers.host).toLowerCase();
  if (!host) return false;
  const hostname = host.replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '::1';
}

const server = http.createServer(async (req, res) => {
  try {
    if (!hostAllowed(req)) return sendError(res, 403);
    const url = new URL(req.url, `http://127.0.0.1:${currentPort}`);
    if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
    if (req.method !== 'GET' && req.method !== 'HEAD') return sendError(res, 405);
    return await serveStatic(req, res, url);
  } catch (err) {
    console.error('[server] 未处理错误：', err);
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: '服务器内部错误' }));
    } else {
      res.end();
    }
  }
});

function openBrowser(url) {
  if (!SHOULD_OPEN) return;
  if (process.platform === 'win32') {
    spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
  } else if (process.platform === 'darwin') {
    spawn('open', [url], { detached: true, stdio: 'ignore' }).unref();
  } else {
    spawn('xdg-open', [url], { detached: true, stdio: 'ignore' }).unref();
  }
}

function checkExistingInstance(port) {
  return new Promise((resolve) => {
    const req = http.get(
      {
        host: '127.0.0.1',
        port,
        path: '/api/health',
        timeout: 700,
        headers: { Host: `127.0.0.1:${port}` },
      },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          try {
            resolve(JSON.parse(body)?.app === 'shicai-hr-workbench');
          } catch {
            resolve(false);
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
  });
}

function listen(port, attempts = 0) {
  currentPort = port;
  server.once('error', async (err) => {
    if (err.code === 'EADDRINUSE' && attempts < 10) {
      if (await checkExistingInstance(port)) {
        const url = `http://127.0.0.1:${port}`;
        console.log(`拾才工作台已经在运行：${url}`);
        openBrowser(url);
        return;
      }
      console.log(`端口 ${port} 已被占用，尝试 ${port + 1}...`);
      setTimeout(() => listen(port + 1, attempts + 1), 120);
    } else {
      console.error('工作台启动失败：', err.message);
      process.exitCode = 1;
    }
  });
  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}`;
    console.log('');
    console.log('  拾才 · 私人招聘工作台已启动');
    console.log(`  ${url}`);
    console.log(`  数据文件：${STATE_FILE}`);
    console.log(`  简历附件：${FILES_DIR}`);
    console.log(`  自动备份：${BACKUP_DIR}`);
    console.log('  仅本机可访问 · 按 Ctrl+C 停止');
    console.log('');
    openBrowser(url);
  });
}

async function main() {
  try {
    ensureDirs();
    await migrateLegacyStorage();
  } catch (err) {
    console.error('');
    console.error('  无法创建存储文件夹：');
    console.error(`  简历附件：${FILES_DIR}`);
    console.error(`  自动备份：${BACKUP_DIR}`);
    console.error(`  原因：${err.message}`);
    console.error('  请确认目标磁盘存在、当前账户有写入权限，或修改 storage.config.json。');
    console.error('');
    process.exitCode = 1;
    return;
  }
  try {
    const stat = await fsp.stat(STATE_FILE);
    lastBackupAt = stat.mtimeMs;
  } catch {
    lastBackupAt = 0;
  }
  listen(DEFAULT_PORT);
}

function shutdown() {
  console.log('\n正在关闭工作台...');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

main();
