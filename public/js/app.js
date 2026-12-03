import { icon, mountSprite } from './icons.js';
import {
  initStore,
  getState,
  subscribeStatus,
  getActiveApplications,
  getOpenJobs,
  getAttentionItems,
  getOpenTasks,
  retryConnection,
  clearAllData,
} from './store.js';
import {
  toast,
  confirmDialog,
  closeAllOverlays,
} from './ui.js';
import { esc, formatDateInput, daysUntil, relativeTime } from './utils.js';
import { render as renderDashboard } from './views/dashboard.js';
import { render as renderJobs } from './views/jobs.js';
import { render as renderCandidates } from './views/candidates.js';
import { render as renderPipeline } from './views/pipeline.js';
import { render as renderInterviews } from './views/interviews.js';
import { render as renderOffers } from './views/offers.js';
import { render as renderOnboarding } from './views/onboarding.js';
import { render as renderTasks } from './views/tasks.js';
import { render as renderReports } from './views/reports.js';
import { render as renderSettings } from './views/settings.js';
import {
  openJobForm,
  openCandidateForm,
  openInterviewForm,
  openTaskForm,
  go,
} from './actions.js';

const VIEWS = {
  '/dashboard': { render: renderDashboard, title: '工作台', crumb: '概览' },
  '/jobs': { render: renderJobs, title: '职位管理', crumb: '职位管理' },
  '/candidates': { render: renderCandidates, title: '候选人库', crumb: '候选人库' },
  '/pipeline': { render: renderPipeline, title: '招聘流程', crumb: '招聘流程' },
  '/interviews': { render: renderInterviews, title: '面试安排', crumb: '面试安排' },
  '/offers': { render: renderOffers, title: 'Offer 管理', crumb: 'Offer 管理' },
  '/onboarding': { render: renderOnboarding, title: '入职跟进', crumb: '入职跟进' },
  '/tasks': { render: renderTasks, title: '待办事项', crumb: '待办事项' },
  '/reports': { render: renderReports, title: '数据报表', crumb: '数据报表' },
  '/settings': { render: renderSettings, title: '设置与数据', crumb: '设置' },
};

const PAGE_ITEMS = [
  { path: '/dashboard', label: '工作台概览', icon: 'dashboard' },
  { path: '/pipeline', label: '招聘流程看板', icon: 'kanban' },
  { path: '/candidates', label: '候选人库', icon: 'users' },
  { path: '/jobs', label: '职位管理', icon: 'briefcase' },
  { path: '/interviews', label: '面试安排', icon: 'calendar' },
  { path: '/offers', label: 'Offer 管理', icon: 'file-check' },
  { path: '/onboarding', label: '入职跟进', icon: 'door' },
  { path: '/tasks', label: '待办事项', icon: 'checkSquare' },
  { path: '/reports', label: '数据报表', icon: 'chart' },
  { path: '/settings', label: '设置与数据', icon: 'settings' },
];

let currentPath = '';
let currentParams = null;
let refreshTimer = null;
let commandState = null;
let notifications = [];
let demoBannerDismissed = sessionStorage.getItem('shicai_demo_banner_dismissed') === '1';

function parseRoute() {
  const raw = location.hash.replace(/^#/, '') || '/dashboard';
  const [pathPart, queryPart] = raw.split('?');
  const path = pathPart.startsWith('/') ? pathPart : `/${pathPart}`;
  return { path, params: new URLSearchParams(queryPart || '') };
}

function hydrateStaticIcons() {
  document.querySelectorAll('[data-icon]').forEach((element) => {
    if (element.dataset.iconReady === '1') return;
    element.innerHTML = icon(element.dataset.icon, 18);
    element.dataset.iconReady = '1';
    element.classList.add('has-icon');
  });
}

function updateShell() {
  const state = getState();
  if (!state) return;
  const settings = state.settings;
  const company = settings.company || '我的公司';
  const companyEl = document.getElementById('workspace-company');
  const logoEl = document.getElementById('workspace-logo');
  if (companyEl) companyEl.textContent = company;
  if (logoEl) logoEl.textContent = company.trim().slice(0, 1) || '拾';
  const avatarEl = document.getElementById('user-avatar');
  if (avatarEl) {
    avatarEl.textContent = (settings.hrName || 'HR').trim().slice(0, 1) || 'HR';
    avatarEl.title = `${settings.hrName || '招聘 HR'} · ${settings.hrTitle || ''}`;
  }
  document.getElementById('page-crumb').textContent =
    VIEWS[currentPath]?.crumb || '工作台';

  const openJobs = getOpenJobs();
  const activeApps = getActiveApplications();
  const actionTasks = getOpenTasks().filter((task) => {
    if (!task.dueDate) return false;
    return task.dueDate <= formatDateInput();
  });
  const upcomingInterviews = state.interviews.filter(
    (interview) =>
      interview.status !== '已取消' &&
      !interview.feedback &&
      new Date(interview.scheduledAt) >= new Date(Date.now() - 30 * 60000)
  );
  const countMap = {
    jobs: openJobs.length,
    candidates: state.candidates.length,
    pipeline: activeApps.length,
    interviews: upcomingInterviews.length,
    offers: state.offers.filter((offer) => !['已拒绝', '已入职'].includes(offer.status)).length,
    onboarding: state.onboardings.filter((record) => record.status !== '已完成').length,
    tasks: actionTasks.length,
  };
  document.querySelectorAll('[data-count]').forEach((element) => {
    const count = countMap[element.dataset.count];
    element.textContent = count > 0 ? String(count) : '';
  });
}

function updateActiveNav() {
  document.querySelectorAll('.nav-item[data-route]').forEach((item) => {
    const isActive = item.dataset.route === currentPath;
    item.classList.toggle('is-active', isActive);
    if (isActive) item.setAttribute('aria-current', 'page');
    else item.removeAttribute('aria-current');
  });
}

function updateSaveIndicator(payload) {
  const element = document.getElementById('save-indicator');
  if (!element) return;
  const label = element.querySelector('.save-label');
  element.classList.toggle('is-saving', payload.status === 'saving');
  element.classList.toggle('is-offline', payload.status === 'offline' || payload.offline);
  if (payload.status === 'saving') {
    label.textContent = '保存中';
    element.title = '正在保存到本机';
  } else if (payload.status === 'offline' || payload.offline) {
    label.textContent = '离线暂存';
    element.title = '本地服务未连接，修改暂存在浏览器中';
  } else {
    label.textContent = '已保存';
    element.title = payload.lastSavedAt
      ? `上次保存：${new Date(payload.lastSavedAt).toLocaleString('zh-CN')}`
      : '数据只保存在本机';
  }
}

function renderBanners() {
  const container = document.getElementById('system-banner-root');
  if (!container) return;
  const state = getState();
  const isOffline = document.getElementById('save-indicator')?.classList.contains('is-offline');
  const banners = [];
  if (state?.meta.demo && !demoBannerDismissed) {
    banners.push(`<div class="banner banner-demo">
      <div class="banner-copy">${icon('sparkles', 15)}<span><strong>欢迎来到拾才。</strong> 当前展示的是示例数据，方便你快速了解完整流程。</span></div>
      <div class="banner-actions">
        <button class="btn btn-xs btn-secondary" type="button" data-banner-dismiss>先浏览一下</button>
        <button class="btn btn-xs btn-primary" type="button" data-banner-start>清空示例，开始使用</button>
      </div>
    </div>`);
  }
  if (isOffline) {
    banners.push(`<div class="banner banner-offline">
      <div class="banner-copy">${icon('alert', 15)}<span><strong>本地服务未连接。</strong> 当前修改暂存在浏览器，请确认启动工作台的窗口仍在运行。</span></div>
      <div class="banner-actions"><button class="btn btn-xs btn-secondary" type="button" data-retry-connection>重试连接</button></div>
    </div>`);
  }
  container.innerHTML = banners.join('');
  container.querySelector('[data-banner-dismiss]')?.addEventListener('click', () => {
    demoBannerDismissed = true;
    sessionStorage.setItem('shicai_demo_banner_dismissed', '1');
    renderBanners();
  });
  container.querySelector('[data-banner-start]')?.addEventListener('click', async () => {
    const yes = await confirmDialog({
      title: '清空示例数据，开始自己的招聘工作？',
      message: '所有示例职位、候选人和流程都会被删除，工作台会回到空白状态。示例数据不会影响你之后录入的真实数据。',
      confirmLabel: '清空示例',
    });
    if (!yes) return;
    await clearAllData();
    toast('示例数据已清空，开始创建你的第一个职位吧');
    go('#/jobs');
  });
  container.querySelector('[data-retry-connection]')?.addEventListener('click', async () => {
    const result = await retryConnection();
    if (result.ok) {
      toast('已重新连接本地服务');
      renderBanners();
    } else {
      toast('仍然无法连接，请确认工作台服务正在运行', { type: 'error' });
    }
  });
}

async function renderRoute(options = {}) {
  const { preserveScroll = false, triggeredByRefresh = false } = options;
  const { path, params } = parseRoute();
  const view = VIEWS[path];
  if (!view) {
    location.replace('#/dashboard');
    return;
  }
  const root = document.getElementById('view-root');
  const previousScroll = window.scrollY;
  currentPath = path;
  currentParams = params;
  updateShell();
  updateActiveNav();
  updateNotifications();
  document.title = `${view.title} · 拾才`;
  try {
    const result = view.render({ params });
    root.innerHTML = result.html;
    result.mount?.(root);
    if (typeof result.afterRender === 'function') result.afterRender(root);
    if (!preserveScroll && !triggeredByRefresh) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    } else if (preserveScroll) {
      requestAnimationFrame(() => window.scrollTo({ top: previousScroll, behavior: 'auto' }));
    }
    updateShell();
  } catch (err) {
    console.error('[view] 渲染失败', err);
    root.innerHTML = `<div class="view"><div class="panel panel-pad" style="max-width:620px;margin:8vh auto;text-align:center">
      <div class="empty-icon" style="margin:0 auto 12px">${icon('alert', 26)}</div>
      <h2 style="font-family:var(--serif);font-size:22px;margin-bottom:6px">页面暂时没有加载出来</h2>
      <p class="muted small" style="margin-bottom:16px">${esc(err.message || '发生了一个未预期的错误')}</p>
      <button class="btn btn-primary" type="button" data-reload-page>刷新页面</button>
    </div></div>`;
    root.querySelector('[data-reload-page]')?.addEventListener('click', () => location.reload());
  }
}

function scheduleRefresh() {
  clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    renderRoute({ preserveScroll: true, triggeredByRefresh: true });
  }, 20);
}

/* ---------------- 通知 ---------------- */

function updateNotifications() {
  notifications = getAttentionItems();
  const dot = document.getElementById('notify-dot');
  if (dot) dot.hidden = notifications.length === 0;
  const popover = document.getElementById('notifications-popover');
  if (!popover || popover.hidden) return;
  renderNotificationPopover();
}

function renderNotificationPopover() {
  const popover = document.getElementById('notifications-popover');
  if (!popover) return;
  let listHtml;
  if (notifications.length) {
    const rows = notifications.map((item) => {
      const iconName =
        item.type === 'feedback'
          ? 'message'
          : item.type === 'offer'
          ? 'file-text'
          : item.type === 'onboarding'
          ? 'door'
          : 'clock';
      return `<button class="notify-item" type="button" data-notify-route="${esc(item.route)}">
        <span class="notify-item-icon">${icon(iconName, 14)}</span>
        <span class="notify-item-copy"><strong>${esc(item.title)}</strong><span>${esc(item.meta)}</span></span>
        ${icon('chevron-right', 13)}
      </button>`;
    });
    listHtml = `<div class="notify-list">${rows.join('')}</div>`;
  } else {
    listHtml = `<div class="inline-empty" style="padding:26px"><strong>暂时没有提醒</strong><span>面试反馈、Offer 到期和入职准备都会出现在这里。</span></div>`;
  }
  popover.innerHTML = `
    <div class="notify-head">
      <strong>提醒</strong>
      <span class="badge ${notifications.some((item) => item.severity === 'high') ? 'badge-coral' : 'badge-gray'}">${notifications.length} 条</span>
    </div>
    ${listHtml}
    <div class="notify-foot"><span>只显示最需要关注的 ${notifications.length} 项</span><button class="text-link" type="button" data-notify-tasks>打开待办</button></div>
  `;
  popover.querySelectorAll('[data-notify-route]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closePopovers();
      go(btn.dataset.notifyRoute);
    });
  });
  popover.querySelector('[data-notify-tasks]')?.addEventListener('click', () => {
    closePopovers();
    go('#/tasks');
  });
}

function closePopovers() {
  document.getElementById('notifications-popover')?.setAttribute('hidden', '');
  document.getElementById('quick-menu')?.setAttribute('hidden', '');
  document.getElementById('notifications-btn')?.setAttribute('aria-expanded', 'false');
  document.getElementById('quick-add-btn')?.setAttribute('aria-expanded', 'false');
}

/* ---------------- 命令面板 ---------------- */

function getCommandItems(query) {
  const state = getState();
  const q = query.trim().toLowerCase();
  const actions = [
    {
      group: '快捷操作',
      title: '新建职位',
      sub: '开启一个新的招聘需求',
      icon: 'briefcase',
      type: '操作',
      run: () => openJobForm(),
    },
    {
      group: '快捷操作',
      title: '添加候选人',
      sub: '录入资料并加入人才库',
      icon: 'user-plus',
      type: '操作',
      run: () => openCandidateForm(),
    },
    {
      group: '快捷操作',
      title: '安排面试',
      sub: '为候选人创建一场面试',
      icon: 'calendar-plus',
      type: '操作',
      run: () => openInterviewForm(),
    },
    {
      group: '快捷操作',
      title: '记录待办',
      sub: '把下一步放进清单',
      icon: 'checkSquare',
      type: '操作',
      run: () => openTaskForm(),
    },
  ];
  const pageItems = PAGE_ITEMS.map((item) => ({
    group: '前往页面',
    title: item.label,
    sub: `#${item.path}`,
    icon: item.icon,
    type: '页面',
    run: () => go(`#${item.path}`),
  }));
  const candidates = (state?.candidates || []).map((candidate) => ({
    group: '候选人',
    title: candidate.name,
    sub: `${candidate.currentTitle || '—'}${candidate.currentCompany ? ` @ ${candidate.currentCompany}` : ''}${candidate.phone ? ` · ${candidate.phone}` : ''}`,
    icon: 'user',
    type: '候选人',
    search: `${candidate.name} ${candidate.currentTitle} ${candidate.currentCompany} ${candidate.phone} ${candidate.email} ${(candidate.tags || []).join(' ')}`.toLowerCase(),
    run: () => go(`#/candidates?id=${candidate.id}`),
  }));
  const jobs = (state?.jobs || []).map((job) => ({
    group: '职位',
    title: job.title,
    sub: `${job.department || '—'} · ${job.location || '—'} · ${job.status}`,
    icon: 'briefcase',
    type: '职位',
    search: `${job.title} ${job.department} ${job.location} ${(job.tags || []).join(' ')}`.toLowerCase(),
    run: () => go(`#/jobs?id=${job.id}`),
  }));
  let pool = [...actions, ...pageItems, ...candidates, ...jobs];
  if (q) {
    pool = pool.filter((item) => {
      const haystack = `${item.title} ${item.sub} ${item.search || ''}`.toLowerCase();
      return haystack.includes(q);
    });
  }
  const grouped = [];
  const seen = new Map();
  for (const item of pool) {
    if (!seen.has(item.group)) {
      seen.set(item.group, []);
      grouped.push(item.group);
    }
    const bucket = seen.get(item.group);
    if (bucket.length < (item.group === '候选人' || item.group === '职位' ? 5 : 10)) bucket.push(item);
  }
  const ordered = q
    ? grouped
    : ['快捷操作', '前往页面', '候选人', '职位'].filter((group) => seen.has(group));
  return ordered.map((group) => ({ group, items: seen.get(group) }));
}

function openCommandPalette() {
  if (document.querySelector('.command-backdrop')) return;
  closePopovers();
  const root = document.getElementById('command-palette-root');
  const backdrop = document.createElement('div');
  backdrop.className = 'command-backdrop';
  backdrop.innerHTML = `
    <div class="command-box" role="dialog" aria-modal="true" aria-label="全局搜索">
      <div class="command-input-wrap">
        ${icon('search', 18)}
        <input class="command-input" type="text" placeholder="搜索候选人、职位，或输入操作…" autocomplete="off" spellcheck="false" />
        <span class="command-kbd">Esc</span>
      </div>
      <div class="command-results"></div>
      <div class="command-footer">
        <span><kbd>↑</kbd><kbd>↓</kbd> 选择 · <kbd>Enter</kbd> 打开</span>
        <span>拾才全局搜索</span>
      </div>
    </div>
  `;
  root.appendChild(backdrop);
  requestAnimationFrame(() => backdrop.classList.add('is-open'));
  const input = backdrop.querySelector('.command-input');
  const resultsEl = backdrop.querySelector('.command-results');
  let selectedIndex = 0;
  let flatItems = [];

  const renderResults = () => {
    const groups = getCommandItems(input.value);
    flatItems = groups.flatMap((group) => group.items);
    if (selectedIndex >= flatItems.length) selectedIndex = Math.max(0, flatItems.length - 1);
    if (!flatItems.length) {
      resultsEl.innerHTML = `<div class="command-empty">没有找到「${esc(input.value)}」相关内容<br><span class="small faint">试试搜索姓名、公司、职位名称，或「新建职位」</span></div>`;
      return;
    }
    let index = 0;
    resultsEl.innerHTML = groups
      .map(
        (group) => `<div class="command-group">
          <div class="command-group-label">${esc(group.group)}</div>
          ${group.items
            .map((item) => {
              const current = index;
              index += 1;
              return `<button class="command-item ${current === selectedIndex ? 'is-selected' : ''}" type="button" data-command-index="${current}">
                <span class="command-icon">${icon(item.icon, 14)}</span>
                <span class="command-item-copy"><span class="command-item-title">${esc(item.title)}</span><span class="command-item-sub">${esc(item.sub)}</span></span>
                <span class="command-item-type">${esc(item.type)}</span>
              </button>`;
            })
            .join('')}
        </div>`
      )
      .join('');
    resultsEl.querySelectorAll('[data-command-index]').forEach((btn) => {
      btn.addEventListener('mouseenter', () => {
        selectedIndex = Number(btn.dataset.commandIndex);
        highlight();
      });
      btn.addEventListener('click', () => runCommand(Number(btn.dataset.commandIndex)));
    });
  };

  const highlight = () => {
    resultsEl.querySelectorAll('[data-command-index]').forEach((btn) => {
      btn.classList.toggle('is-selected', Number(btn.dataset.commandIndex) === selectedIndex);
      if (Number(btn.dataset.commandIndex) === selectedIndex) {
        btn.scrollIntoView({ block: 'nearest' });
      }
    });
  };

  const close = () => {
    backdrop.classList.remove('is-open');
    document.removeEventListener('keydown', onKey);
    setTimeout(() => {
      backdrop.remove();
      commandState = null;
    }, 120);
  };

  const runCommand = (index) => {
    const item = flatItems[index];
    if (!item) return;
    close();
    setTimeout(() => item.run(), 30);
  };

  const onKey = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      selectedIndex = Math.min(flatItems.length - 1, selectedIndex + 1);
      highlight();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      selectedIndex = Math.max(0, selectedIndex - 1);
      highlight();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runCommand(selectedIndex);
    }
  };

  input.addEventListener('input', () => {
    selectedIndex = 0;
    renderResults();
  });
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('mousedown', (event) => {
    if (event.target === backdrop) close();
  });
  renderResults();
  setTimeout(() => input.focus(), 20);
  commandState = { close };
}

/* ---------------- 事件绑定 ---------------- */

function bindShellEvents() {
  window.addEventListener('hashchange', () => {
    closeAllOverlays();
    closePopovers();
    document.body.classList.remove('sidebar-open');
    renderRoute();
  });

  document.addEventListener('shicai:refresh', scheduleRefresh);

  document.getElementById('menu-btn')?.addEventListener('click', () => {
    document.body.classList.toggle('sidebar-open');
  });
  document.getElementById('sidebar-close')?.addEventListener('click', () => {
    document.body.classList.remove('sidebar-open');
  });
  document.getElementById('sidebar-scrim')?.addEventListener('click', () => {
    document.body.classList.remove('sidebar-open');
  });
  document.getElementById('primary-nav')?.addEventListener('click', () => {
    document.body.classList.remove('sidebar-open');
  });
  document.getElementById('workspace-card')?.addEventListener('click', () => {
    document.body.classList.remove('sidebar-open');
  });
  document.querySelectorAll('[data-nav]').forEach((element) => {
    element.addEventListener('click', () => {
      go(element.dataset.nav);
    });
  });

  document.getElementById('search-trigger')?.addEventListener('click', openCommandPalette);
  document.getElementById('user-avatar')?.addEventListener('click', () => go('#/settings'));

  document.getElementById('quick-add-btn')?.addEventListener('click', (event) => {
    event.stopPropagation();
    const quick = document.getElementById('quick-menu');
    const isHidden = quick?.hidden;
    closePopovers();
    if (quick) quick.hidden = !isHidden;
    document.getElementById('quick-add-btn')?.setAttribute('aria-expanded', String(isHidden));
  });
  document.querySelectorAll('[data-quick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closePopovers();
      const action = btn.dataset.quick;
      if (action === 'candidate') openCandidateForm();
      else if (action === 'job') openJobForm();
      else if (action === 'interview') openInterviewForm();
      else if (action === 'task') openTaskForm();
    });
  });

  document.getElementById('notifications-btn')?.addEventListener('click', (event) => {
    event.stopPropagation();
    const popover = document.getElementById('notifications-popover');
    const quick = document.getElementById('quick-menu');
    if (quick) quick.hidden = true;
    if (!popover) return;
    const willOpen = popover.hidden;
    if (willOpen) {
      renderNotificationPopover();
      popover.hidden = false;
      document.getElementById('notifications-btn')?.setAttribute('aria-expanded', 'true');
    } else {
      popover.hidden = true;
      document.getElementById('notifications-btn')?.setAttribute('aria-expanded', 'false');
    }
  });

  document.addEventListener('click', (event) => {
    if (!event.target.closest('.popover-wrap')) {
      const popover = document.getElementById('notifications-popover');
      if (popover) popover.hidden = true;
      document.getElementById('notifications-btn')?.setAttribute('aria-expanded', 'false');
    }
    if (!event.target.closest('.quick-wrap')) {
      const quick = document.getElementById('quick-menu');
      if (quick) quick.hidden = true;
      document.getElementById('quick-add-btn')?.setAttribute('aria-expanded', 'false');
    }
  });

  document.addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      if (commandState) commandState.close();
      else openCommandPalette();
    }
    if (event.key === 'Escape') {
      document.body.classList.remove('sidebar-open');
      closePopovers();
      if (commandState) commandState.close();
    }
  });

  document.addEventListener('click', (event) => {
    const link = event.target.closest('a[href^="#/"]');
    if (link) document.body.classList.remove('sidebar-open');
  });
}

function flushOnExit() {
  const state = getState();
  if (!state) return;
  try {
    fetch('/api/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* 浏览器不支持 keepalive 时，localStorage 副本仍会保留。 */
  }
}

async function boot() {
  window.addEventListener('pagehide', flushOnExit);
  mountSprite();
  hydrateStaticIcons();
  try {
    await initStore();
  } catch (err) {
    console.error(err);
    const root = document.getElementById('view-root');
    if (root) {
      root.innerHTML = `<div class="view"><div class="panel panel-pad" style="max-width:560px;margin:10vh auto;text-align:center">
        <div class="empty-icon" style="margin:0 auto 12px">${icon('alert', 26)}</div>
        <h2 style="font-family:var(--serif);font-size:22px;margin-bottom:6px">工作台启动遇到问题</h2>
        <p class="muted small">${esc(err.message || '无法加载本地数据')}</p>
        <button class="btn btn-primary" type="button" data-boot-reload style="margin-top:16px">重新加载</button>
      </div></div>`;
      root.querySelector('[data-boot-reload]')?.addEventListener('click', () => location.reload());
    }
    return;
  }
  bindShellEvents();
  subscribeStatus((payload) => {
    updateSaveIndicator(payload);
    renderBanners();
  });
  updateShell();
  renderBanners();
  if (!location.hash) {
    history.replaceState(null, '', '#/dashboard');
  }
  renderRoute();
}

boot();
