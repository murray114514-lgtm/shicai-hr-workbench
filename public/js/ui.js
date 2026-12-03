import { icon } from './icons.js';
import { esc, initials, stageMeta, formatDateTime, relativeTime } from './utils.js';
import { AVATAR_COLORS } from './data.js';

const layers = [];

/* ---------------- Toast ---------------- */

export function toast(message, options = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return null;
  const { type = 'success', duration = 3400, action = null, description = '' } = options;
  while (root.children.length >= 4) root.firstElementChild?.remove();
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', 'status');
  const icons = { success: 'check', error: 'alert', warning: 'alert', info: 'info' };
  el.innerHTML = `
    <span class="toast-icon">${icon(icons[type] || 'info', 17)}</span>
    <div class="toast-copy">
      <strong>${esc(message)}</strong>
      ${description ? `<span>${esc(description)}</span>` : ''}
    </div>
    ${action ? `<button class="toast-action" type="button">${esc(action.label)}</button>` : ''}
    <button class="toast-close" type="button" aria-label="关闭提示">${icon('x', 14)}</button>
  `;
  const remove = () => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 180);
  };
  el.querySelector('.toast-close').addEventListener('click', remove);
  if (action) {
    el.querySelector('.toast-action').addEventListener('click', () => {
      remove();
      action.onClick?.();
    });
  }
  root.appendChild(el);
  requestAnimationFrame(() => el.classList.add('is-visible'));
  if (duration) setTimeout(remove, duration);
  return el;
}

/* ---------------- Overlay 基础 ---------------- */

function syncBodyLock() {
  document.body.classList.toggle('overlay-open', layers.length > 0);
}

function installEscape() {
  if (installEscape.installed) return;
  installEscape.installed = true;
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && layers.length) {
      event.preventDefault();
      layers[layers.length - 1].close();
    }
    if (event.key === 'Tab' && layers.length) {
      const top = layers[layers.length - 1];
      const focusables = Array.from(
        top.element.querySelectorAll(
          'button:not([disabled]), [href], input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      ).filter((el) => el.offsetParent !== null);
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });
}

function makeLayer(element, kind) {
  installEscape();
  const lastFocus = document.activeElement;
  const root = document.getElementById('overlay-root');
  root.appendChild(element);
  let closed = false;
  const layer = {
    element,
    close(result) {
      if (closed) return;
      closed = true;
      element.classList.add('is-closing');
      setTimeout(() => {
        element.remove();
        const idx = layers.indexOf(layer);
        if (idx >= 0) layers.splice(idx, 1);
        syncBodyLock();
        if (lastFocus instanceof HTMLElement) lastFocus.focus?.({ preventScroll: true });
      }, 170);
      layer.onClose?.(result);
    },
  };
  layers.push(layer);
  syncBodyLock();
  requestAnimationFrame(() => {
    element.classList.add('is-open');
    const focusTarget = element.querySelector('[data-autofocus]') || element.querySelector('.js-initial-focus');
    if (focusTarget) focusTarget.focus({ preventScroll: true });
    else {
      const first = element.querySelector(
        'button, input:not([type="hidden"]), select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      first?.focus({ preventScroll: true });
    }
  });
  return layer;
}

/* ---------------- Modal ---------------- */

export function openModal(options = {}) {
  const {
    title = '',
    subtitle = '',
    content = '',
    footer = '',
    size = 'md',
    eyebrow = '',
    onMount = null,
    className = '',
    closeOnBackdrop = true,
  } = options;
  const wrapper = document.createElement('div');
  wrapper.className = `modal-backdrop ${className}`;
  wrapper.innerHTML = `
    <div class="modal modal-${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="modal-head">
        <div>
          ${eyebrow ? `<div class="eyebrow">${esc(eyebrow)}</div>` : ''}
          <h2>${esc(title)}</h2>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
        </div>
        <button class="icon-btn modal-close" type="button" aria-label="关闭" data-close-modal>${icon('x', 18)}</button>
      </div>
      <div class="modal-body">${content}</div>
      ${footer ? `<div class="modal-foot">${footer}</div>` : ''}
    </div>
  `;
  const layer = makeLayer(wrapper, 'modal');
  wrapper.addEventListener('mousedown', (event) => {
    if (event.target === wrapper && closeOnBackdrop) layer.close();
  });
  wrapper.querySelectorAll('[data-close-modal]').forEach((btn) => btn.addEventListener('click', () => layer.close()));
  const modal = layer.element.querySelector('.modal');
  if (onMount) onMount(modal, layer);
  return layer;
}

/* ---------------- Drawer ---------------- */

export function openDrawer(options = {}) {
  const {
    title = '',
    subtitle = '',
    eyebrow = '',
    content = '',
    footer = '',
    size = 'lg',
    onMount = null,
    className = '',
    headExtra = '',
    closeOnBackdrop = true,
  } = options;
  const wrapper = document.createElement('div');
  wrapper.className = `drawer-backdrop ${className}`;
  wrapper.innerHTML = `
    <aside class="drawer drawer-${size}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <header class="drawer-head">
        <div class="drawer-heading">
          ${eyebrow ? `<div class="eyebrow">${esc(eyebrow)}</div>` : ''}
          <h2>${esc(title)}</h2>
          ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
        </div>
        <div class="drawer-head-actions">
          ${headExtra}
          <button class="icon-btn" type="button" aria-label="关闭" data-close-drawer>${icon('x', 19)}</button>
        </div>
      </header>
      <div class="drawer-body">${content}</div>
      ${footer ? `<footer class="drawer-foot">${footer}</footer>` : ''}
    </aside>
  `;
  const layer = makeLayer(wrapper, 'drawer');
  wrapper.addEventListener('mousedown', (event) => {
    if (event.target === wrapper && closeOnBackdrop) layer.close();
  });
  wrapper.querySelectorAll('[data-close-drawer]').forEach((btn) => btn.addEventListener('click', () => layer.close()));
  const drawer = wrapper.querySelector('.drawer');
  if (onMount) onMount(drawer, layer);
  return layer;
}

export function closeAllOverlays() {
  [...layers].reverse().forEach((layer) => layer.close());
}

export function confirmDialog(options = {}) {
  const {
    title = '确认操作',
    message = '',
    confirmLabel = '确认',
    cancelLabel = '取消',
    danger = false,
    hint = '',
  } = options;
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(value);
    };
    const layer = openModal({
      title,
      size: 'sm',
      content: `
        <p class="confirm-message">${esc(message)}</p>
        ${hint ? `<p class="confirm-hint">${esc(hint)}</p>` : ''}
        ${danger ? `<div class="inline-warning">${icon('alert', 16)} 此操作不可撤销，请谨慎确认。</div>` : ''}
      `,
      footer: `
        <button class="btn btn-ghost" type="button" data-cancel>${esc(cancelLabel)}</button>
        <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" type="button" data-confirm data-autofocus>${esc(confirmLabel)}</button>
      `,
      onMount(modal, instance) {
        modal.querySelector('[data-cancel]').addEventListener('click', () => instance.close(false));
        modal.querySelector('[data-confirm]').addEventListener('click', () => {
          finish(true);
          instance.close();
        });
        instance.onClose = () => finish(false);
      },
    });
  });
}

/* ---------------- 展示组件 ---------------- */

export function avatar(name, color, size = 'md', options = {}) {
  const palette = color || AVATAR_COLORS[0];
  return `<span class="avatar avatar-${size}" style="--avatar-color:${esc(palette)}" title="${esc(name)}">${esc(
    initials(name)
  )}${options.starred ? `<i class="avatar-star">${icon('star-filled', 10)}</i>` : ''}</span>`;
}

export function stageBadge(stage, dot = true) {
  const meta = stageMeta(stage);
  return `<span class="badge stage-badge" style="--stage-color:${meta.color}">${
    dot ? '<i class="badge-dot"></i>' : ''
  }${esc(meta.label)}</span>`;
}

const BADGE_TONES = {
  招聘中: 'green',
  暂停: 'amber',
  已关闭: 'gray',
  草稿: 'gray',
  审批中: 'amber',
  已发出: 'blue',
  已接受: 'green',
  已拒绝: 'red',
  已入职: 'green',
  待确认: 'amber',
  已确认: 'blue',
  待反馈: 'coral',
  已完成: 'green',
  已取消: 'gray',
  待入职: 'blue',
  入职中: 'amber',
  高: 'red',
  中: 'amber',
  低: 'gray',
  强烈推荐: 'green',
  推荐: 'green',
  待定: 'amber',
  不推荐: 'red',
  '进行中': 'green',
  '已淘汰': 'red',
  '已放弃': 'gray',
};

export function badge(text, tone = null, dot = false) {
  const finalTone = tone || BADGE_TONES[text] || 'gray';
  return `<span class="badge badge-${finalTone}">${dot ? '<i class="badge-dot"></i>' : ''}${esc(text)}</span>`;
}

export function priorityBadge(priority) {
  return `<span class="priority priority-${priority === '高' ? 'high' : priority === '低' ? 'low' : 'mid'}">${esc(
    priority
  )}</span>`;
}

export function priorityDot(priority) {
  return `<span class="priority-dot priority-${priority === '高' ? 'high' : priority === '低' ? 'low' : 'mid'}" title="${
    priority === '高' ? '高优先级' : priority === '低' ? '低优先级' : '中优先级'
  }"></span>`;
}

export function scorePill(score, compact = false) {
  if (!score) return `<span class="score score-empty">${compact ? '—' : '暂无评分'}</span>`;
  const cls = score >= 4.5 ? 'excellent' : score >= 4 ? 'good' : score >= 3.5 ? 'ok' : 'low';
  return `<span class="score score-${cls}">${icon('star-filled', 12)} ${Number(score).toFixed(1)}</span>`;
}

export function stars(score, size = 14) {
  const value = Number(score) || 0;
  return `<span class="stars" aria-label="${value} 分">${Array.from({ length: 5 }, (_, i) => {
    return `<span class="${i < Math.round(value) ? 'star-on' : 'star-off'}">${icon('star-filled', size)}</span>`;
  }).join('')}</span>`;
}

export function emptyState(iconName, title, description = '', action = '', extraClass = '') {
  return `
    <div class="empty-state ${extraClass}">
      <div class="empty-icon">${icon(iconName, 26)}</div>
      <h3>${esc(title)}</h3>
      ${description ? `<p>${esc(description)}</p>` : ''}
      ${action ? `<div class="empty-action">${action}</div>` : ''}
    </div>
  `;
}

export function inlineEmpty(title, description = '') {
  return `<div class="inline-empty"><strong>${esc(title)}</strong>${description ? `<span>${esc(description)}</span>` : ''}</div>`;
}

export function sectionHeader(title, subtitle = '', action = '', className = '') {
  return `
    <div class="section-header ${className}">
      <div>
        <h2>${esc(title)}</h2>
        ${subtitle ? `<p>${esc(subtitle)}</p>` : ''}
      </div>
      ${action ? `<div class="section-action">${action}</div>` : ''}
    </div>
  `;
}

export function formField(options = {}) {
  const {
    label,
    name,
    type = 'text',
    value = '',
    placeholder = '',
    required = false,
    hint = '',
    options: choiceOptions = [],
    rows = 3,
    span = 1,
    attrs = '',
    disabled = false,
    min,
    max,
    step,
  } = options;
  const id = `f_${name}_${Math.random().toString(36).slice(2, 7)}`;
  let control = '';
  if (type === 'select') {
    control = `<select id="${id}" name="${esc(name)}" ${required ? 'required' : ''} ${disabled ? 'disabled' : ''} ${attrs}>
      ${
        !required && !choiceOptions.some((opt) => (typeof opt === 'string' ? opt : opt.value) === value)
          ? `<option value="">请选择</option>`
          : ''
      }
      ${choiceOptions
        .map((opt) => {
          const optionValue = typeof opt === 'string' ? opt : opt.value;
          const optionLabel = typeof opt === 'string' ? opt : opt.label;
          return `<option value="${esc(optionValue)}" ${String(optionValue) === String(value) ? 'selected' : ''}>${esc(
            optionLabel
          )}</option>`;
        })
        .join('')}
    </select>`;
  } else if (type === 'textarea') {
    control = `<textarea id="${id}" name="${esc(name)}" rows="${rows}" placeholder="${esc(
      placeholder
    )}" ${required ? 'required' : ''} ${disabled ? 'disabled' : ''} ${attrs}>${esc(value)}</textarea>`;
  } else {
    control = `<input id="${id}" type="${esc(type)}" name="${esc(name)}" value="${esc(
      value
    )}" placeholder="${esc(placeholder)}" ${required ? 'required' : ''} ${disabled ? 'disabled' : ''} ${
      min !== undefined ? `min="${esc(min)}"` : ''
    } ${max !== undefined ? `max="${esc(max)}"` : ''} ${step !== undefined ? `step="${esc(step)}"` : ''} ${attrs}>`;
  }
  return `
    <label class="field field-span-${span}" for="${id}">
      <span class="field-label">${esc(label)}${required ? '<em>*</em>' : ''}</span>
      ${control}
      ${hint ? `<span class="field-hint">${esc(hint)}</span>` : ''}
    </label>
  `;
}

export function segmented(options, active, name = 'segment') {
  return `<div class="segmented" role="tablist" data-segment="${esc(name)}">${options
    .map((opt) => {
      const value = typeof opt === 'string' ? opt : opt.value;
      const label = typeof opt === 'string' ? opt : opt.label;
      const count = typeof opt === 'string' ? null : opt.count;
      return `<button type="button" role="tab" class="segment ${
        String(value) === String(active) ? 'is-active' : ''
      }" data-value="${esc(value)}" aria-selected="${String(value) === String(active)}">${esc(label)}${
        count !== undefined && count !== null ? `<span>${count}</span>` : ''
      }</button>`;
    })
    .join('')}</div>`;
}

export function timeline(activities = [], options = {}) {
  const { empty = '暂无动态' } = options;
  if (!activities.length) return inlineEmpty(empty);
  const ICONS = {
    stage: 'kanban',
    note: 'message',
    candidate: 'user',
    job: 'briefcase',
    interview: 'calendar',
    feedback: 'file-check',
    offer: 'file-text',
    onboarding: 'door',
    reject: 'x',
    file: 'file-text',
  };
  return `<div class="timeline">
    ${activities
      .map(
        (activity) => `<div class="timeline-item">
          <span class="timeline-icon">${icon(ICONS[activity.type] || 'sparkles', 14)}</span>
          <div class="timeline-copy">
            <p>${esc(activity.text)}</p>
            <span>${esc(activity.actor || '系统')} · ${esc(relativeTime(activity.at))}</span>
          </div>
        </div>`
      )
      .join('')}
  </div>`;
}

export function kv(label, value, className = '') {
  return `<div class="kv ${className}"><span>${esc(label)}</span><strong>${value ?? '—'}</strong></div>`;
}

export function progressBar(value, total, tone = 'green') {
  const percent = total ? Math.min(100, Math.round((value / total) * 100)) : 0;
  return `<div class="progress progress-${tone}"><span style="width:${percent}%"></span></div>`;
}

export function detailList(rows = []) {
  return `<dl class="detail-list">${rows
    .map(
      (row) => `<div><dt>${esc(row.label)}</dt><dd>${row.value || '—'}</dd></div>`
    )
    .join('')}</dl>`;
}

export function fileTile(file, options = {}) {
  const { deletable = false, preview = true } = options;
  const ext = String(file.name || '').split('.').pop()?.toUpperCase() || 'FILE';
  const isDemo = file.demo || !file.url;
  return `<div class="file-tile">
    <span class="file-type">${esc(ext)}</span>
    <div class="file-meta">
      <strong>${esc(file.name)}</strong>
      <span>${isDemo ? '示例附件' : `${Math.max(1, Math.round((file.size || 0) / 1024))} KB · ${formatDateTime(file.uploadedAt)}`}</span>
    </div>
    ${
      preview && !isDemo
        ? `<a class="icon-btn" href="${esc(file.url)}" target="_blank" rel="noopener" title="预览 / 下载">${icon(
            'eye',
            16
          )}</a>`
        : ''
    }
    ${deletable ? `<button class="icon-btn danger-hover" type="button" data-delete-file="${esc(file.id)}" title="删除">${icon('trash', 15)}</button>` : ''}
  </div>`;
}

export function tagList(tags = [], max = 5) {
  if (!tags.length) return '<span class="muted">—</span>';
  return `<div class="tag-list">${tags
    .slice(0, max)
    .map((tag) => `<span class="tag">${esc(tag)}</span>`)
    .join('')}${tags.length > max ? `<span class="tag tag-more">+${tags.length - max}</span>` : ''}</div>`;
}

export function activityIcon(type) {
  return (
    {
      stage: 'kanban',
      note: 'message',
      interview: 'calendar',
      feedback: 'file-check',
      offer: 'file-text',
      onboarding: 'door',
      file: 'file-text',
      reject: 'x',
    }[type] || 'sparkles'
  );
}
