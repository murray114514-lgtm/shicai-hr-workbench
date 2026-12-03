import { PIPELINE, STAGE_COLORS, STAGE_LABELS, STAGE_INDEX } from './data.js';

export const $ = (selector, root = document) => root.querySelector(selector);
export const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

export function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function attr(value) {
  return esc(value);
}

export function nl2br(value) {
  return esc(value).replace(/\n/g, '<br>');
}

export function uid(prefix = 'id') {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function sum(list, getter = (x) => x) {
  return list.reduce((acc, item) => acc + (Number(getter(item)) || 0), 0);
}

export function avg(list, getter = (x) => x) {
  if (!list.length) return 0;
  return sum(list, getter) / list.length;
}

export function pct(part, total, decimals = 0) {
  if (!total) return 0;
  return Number(((part / total) * 100).toFixed(decimals));
}

export function pctLabel(part, total, decimals = 0) {
  return `${pct(part, total, decimals)}%`;
}

export function unique(list) {
  return Array.from(new Set(list.filter(Boolean)));
}

export function groupBy(list, keyFn) {
  return list.reduce((acc, item) => {
    const key = keyFn(item);
    (acc[key] ||= []).push(item);
    return acc;
  }, {});
}

export function countBy(list, keyFn) {
  return list.reduce((acc, item) => {
    const key = keyFn(item);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

export function indexBy(list, keyFn) {
  return list.reduce((acc, item) => {
    acc[keyFn(item)] = item;
    return acc;
  }, {});
}

export function range(start, end) {
  return Array.from({ length: Math.max(0, end - start) + 1 }, (_, i) => start + i);
}

export function debounce(fn, wait = 250) {
  let timer = null;
  const wrapped = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
  wrapped.flush = (...args) => {
    clearTimeout(timer);
    fn(...args);
  };
  wrapped.cancel = () => clearTimeout(timer);
  return wrapped;
}

export function sortByDate(list, getter, direction = 'desc') {
  return [...list].sort((a, b) => {
    const av = new Date(getter(a) || 0).getTime();
    const bv = new Date(getter(b) || 0).getTime();
    return direction === 'desc' ? bv - av : av - bv;
  });
}

/* ---------------- 日期与时间 ---------------- */

export function toDate(value) {
  if (!value) return null;
  if (value instanceof Date) return value;
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T00:00:00`);
  }
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function pad(n) {
  return String(n).padStart(2, '0');
}

export function startOfDay(value = new Date()) {
  const d = new Date(value);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function addDays(value, days) {
  const d = new Date(value);
  d.setDate(d.getDate() + days);
  return d;
}

export function sameDay(a, b) {
  const da = toDate(a);
  const db = toDate(b);
  if (!da || !db) return false;
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

export function daysBetween(a, b) {
  const da = startOfDay(a);
  const db = startOfDay(b);
  return Math.round((db - da) / 86400000);
}

export function daysUntil(value) {
  return daysBetween(new Date(), value);
}

export function formatDate(value, fallback = '—') {
  const d = toDate(value);
  if (!d) return fallback;
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function formatDateFull(value, fallback = '—') {
  const d = toDate(value);
  if (!d) return fallback;
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
}

export function formatDateWithWeek(value, fallback = '—') {
  const d = toDate(value);
  if (!d) return fallback;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${weekdayCN(d)}`;
}

export function formatDateShort(value, fallback = '—') {
  const d = toDate(value);
  if (!d) return fallback;
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}`;
}

export function formatTime(value, fallback = '—') {
  const d = toDate(value);
  if (!d) return fallback;
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDateTime(value, fallback = '—') {
  const d = toDate(value);
  if (!d) return fallback;
  return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDateInput(value = new Date()) {
  const d = toDate(value) || new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatDateTimeInput(value = new Date()) {
  const d = toDate(value) || new Date();
  return `${formatDateInput(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatMonth(value) {
  const d = toDate(value);
  return d ? `${d.getFullYear()}年${d.getMonth() + 1}月` : '—';
}

export function weekdayCN(value) {
  const d = toDate(value) || new Date();
  return `周${'日一二三四五六'[d.getDay()]}`;
}

export function dayLabel(value) {
  const diff = daysUntil(value);
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  if (diff === 2) return '后天';
  if (diff === -1) return '昨天';
  if (diff === -2) return '前天';
  return `${formatDate(value)} ${weekdayCN(value)}`;
}

export function relativeTime(value) {
  const d = toDate(value);
  if (!d) return '—';
  const diff = Date.now() - d.getTime();
  const abs = Math.abs(diff);
  const suffix = diff >= 0 ? '前' : '后';
  if (abs < 60 * 1000) return '刚刚';
  if (abs < 60 * 60 * 1000) return `${Math.floor(abs / 60000)} 分钟${suffix}`;
  if (abs < 24 * 60 * 60 * 1000) return `${Math.floor(abs / 3600000)} 小时${suffix}`;
  if (abs < 7 * 24 * 60 * 60 * 1000) return `${Math.floor(abs / 86400000)} 天${suffix}`;
  if (abs < 30 * 24 * 60 * 60 * 1000) return `${Math.floor(abs / 604800000)} 周${suffix}`;
  if (abs < 365 * 24 * 60 * 60 * 1000) return `${Math.floor(abs / 2592000000)} 个月${suffix}`;
  return formatDate(d);
}

export function timeAgo(value) {
  return relativeTime(value);
}

export function greeting(date = new Date()) {
  const h = date.getHours();
  if (h < 6) return '夜深了';
  if (h < 9) return '早上好';
  if (h < 12) return '上午好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

export function startOfWeek(value = new Date()) {
  const d = startOfDay(value);
  const day = d.getDay() || 7;
  d.setDate(d.getDate() - day + 1);
  return d;
}

export function weekDays(value = new Date()) {
  const start = startOfWeek(value);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export function monthKey(value) {
  const d = toDate(value);
  return d ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}` : '';
}

export function lastMonths(count = 6) {
  const now = new Date();
  return Array.from({ length: count }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (count - 1 - i), 1);
    return { key: `${d.getFullYear()}-${pad(d.getMonth() + 1)}`, date: d, label: `${d.getMonth() + 1}月` };
  });
}

export function humanDuration(minutes) {
  const m = Number(minutes) || 0;
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest ? `${h} 小时 ${rest} 分钟` : `${h} 小时`;
}

export function isPast(value) {
  const d = toDate(value);
  return d ? d.getTime() < Date.now() : false;
}

export function isOverdueTask(task) {
  if (!task || task.done) return false;
  return daysUntil(`${task.dueDate}T23:59:59`) < 0;
}

/* ---------------- 展示格式化 ---------------- */

export function initials(name = '') {
  const clean = String(name).trim();
  if (!clean) return '?';
  if (/^[a-zA-Z]/.test(clean)) {
    return clean
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase();
  }
  return clean.slice(0, 1);
}

export function fmtNumber(n) {
  return new Intl.NumberFormat('zh-CN').format(Number(n) || 0);
}

export function fmtCurrency(n) {
  return `¥${fmtNumber(n)}`;
}

export function fmtK(n) {
  return `${fmtNumber(n)}K`;
}

export function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export function truncate(text, length = 80) {
  const str = String(text || '');
  return str.length > length ? `${str.slice(0, length)}…` : str;
}

export function fileExt(name = '') {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

export function stageMeta(key) {
  return PIPELINE.find((s) => s.key === key) || { key, label: key || '未知', short: key || '未知', color: '#8a9188' };
}

export function stageLabel(key) {
  return STAGE_LABELS[key] || key || '—';
}

export function stageColor(key) {
  return STAGE_COLORS[key] || '#8a9188';
}

export function stageIndex(key) {
  return STAGE_INDEX[key] ?? -1;
}

export function scoreOfFeedback(feedback) {
  if (!feedback || !feedback.ratings) return null;
  const values = Object.values(feedback.ratings).filter((v) => Number(v) > 0);
  if (!values.length) return null;
  return Number((values.reduce((a, b) => a + Number(b), 0) / values.length).toFixed(1));
}

export function highlight(text, query) {
  const safe = esc(text);
  if (!query) return safe;
  const q = String(query).trim();
  if (!q) return safe;
  try {
    return safe.replace(new RegExp(`(${escapeRegExp(esc(q))})`, 'gi'), '<mark>$1</mark>');
  } catch {
    return safe;
  }
}

export function escapeRegExp(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/* ---------------- CSV / 下载 / 剪贴板 ---------------- */

export function csvEscape(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function toCSV(headers, rows) {
  const lines = [headers.map(csvEscape).join(',')];
  for (const row of rows) lines.push(row.map(csvEscape).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}

export function parseCSV(text) {
  const source = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < source.length; i += 1) {
    const char = source[i];
    const next = source[i + 1];
    if (inQuotes) {
      if (char === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (char === '"') {
        inQuotes = false;
      } else {
        field += char;
      }
    } else if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field.trim());
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && next === '\n') i += 1;
      row.push(field.trim());
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  row.push(field.trim());
  if (row.some((cell) => cell !== '')) rows.push(row);
  if (!rows.length) return { headers: [], rows: [] };
  const headers = rows.shift().map((h) => h.replace(/\s+/g, ''));
  return { headers, rows };
}

export function downloadBlob(filename, content, type = 'text/plain;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function downloadText(filename, content, type = 'text/plain;charset=utf-8') {
  downloadBlob(filename, content, type);
}

export function stampForFile(date = new Date()) {
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const el = document.createElement('textarea');
      el.value = text;
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      el.remove();
      return true;
    } catch {
      return false;
    }
  }
}

export function isEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || ''));
}

export function isPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

export function avatarColor(name, palette) {
  if (!name) return palette[0];
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) hash = name.charCodeAt(i) + ((hash << 5) - hash);
  return palette[Math.abs(hash) % palette.length];
}

export function parseNumber(value, fallback = 0) {
  const cleaned = String(value ?? '').replace(/[,，\s]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : fallback;
}
