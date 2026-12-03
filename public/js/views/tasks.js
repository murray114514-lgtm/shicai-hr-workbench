import { icon } from '../icons.js';
import {
  openModal,
  toast,
  emptyState,
  badge,
  confirmDialog,
} from '../ui.js';
import {
  getState,
  toggleTask,
  createTask,
  deleteTask,
  taskById,
  candidateById,
  jobById,
  interviewById,
  offerById,
  onboardingById,
  applicationById,
} from '../store.js';
import {
  esc,
  formatDate,
  formatDateInput,
  weekdayCN,
  daysUntil,
  isOverdueTask,
  startOfWeek,
  addDays,
  relativeTime,
} from '../utils.js';
import { openTaskForm, go } from '../actions.js';

let activeTab = 'today';

export function render() {
  const state = getState();
  const tasks = [...state.tasks];
  const today = formatDateInput();
  const weekStart = startOfWeek(new Date());
  const weekEnd = addDays(weekStart, 6);
  const openTasks = tasks.filter((task) => !task.done);
  const counts = {
    today: openTasks.filter((task) => task.dueDate <= today).length,
    week: openTasks.filter((task) => task.dueDate >= formatDateInput(weekStart) && task.dueDate <= formatDateInput(weekEnd)).length,
    all: openTasks.length,
    done: tasks.filter((task) => task.done).length,
  };

  let filtered = [...tasks];
  if (activeTab === 'today') filtered = openTasks.filter((task) => task.dueDate <= today);
  else if (activeTab === 'week')
    filtered = openTasks.filter((task) => {
      const start = formatDateInput(weekStart);
      const end = formatDateInput(weekEnd);
      return task.dueDate >= start && task.dueDate <= end;
    });
  else if (activeTab === 'all') filtered = openTasks;
  else if (activeTab === 'done') filtered = tasks.filter((task) => task.done);

  filtered.sort((a, b) => {
    if (activeTab === 'done') {
      return new Date(b.doneAt || b.createdAt) - new Date(a.doneAt || a.createdAt);
    }
    if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    const weight = { 高: 0, 中: 1, 低: 2 };
    return (weight[a.priority] ?? 1) - (weight[b.priority] ?? 1);
  });

  const groups = groupTasks(filtered, activeTab);
  const totalDoneToday = tasks.filter(
    (task) => task.done && task.doneAt && formatDateInput(task.doneAt) === today
  ).length;

  const html = `
    <div class="view tasks-view">
      <header class="page-head">
        <div class="page-head-copy">
          <div class="eyebrow">TO-DO</div>
          <h1>待办事项</h1>
          <p class="subtitle">招聘是由很多具体的小动作组成的。把下一步放在这里，让今天更聚焦。</p>
        </div>
        <div class="page-head-actions">
          <button class="btn btn-primary" type="button" data-new-task>${icon('plus', 15)} 新建待办</button>
        </div>
      </header>

      <div class="summary-strip">
        <div class="summary-cell"><span>今天需处理</span><strong>${counts.today}<small> 项</small></strong></div>
        <div class="summary-cell"><span>本周待办</span><strong>${counts.week}<small> 项</small></strong></div>
        <div class="summary-cell"><span>全部未完成</span><strong>${counts.all}<small> 项</small></strong></div>
        <div class="summary-cell"><span>今天已完成</span><strong>${totalDoneToday}<small> 项</small></strong></div>
      </div>

      <form class="quick-task-form" id="quick-task-form">
        <span style="color:var(--faint)">${icon('plus', 16)}</span>
        <input type="text" name="title" placeholder="快速添加一项待办，按 Enter 保存…" autocomplete="off" />
        <select class="select-sm" name="dueDate" aria-label="截止日期">
          <option value="${today}">今天</option>
          <option value="${formatDateInput(addDays(new Date(), 1))}">明天</option>
          <option value="${formatDateInput(addDays(new Date(), 3))}">三天后</option>
        </select>
        <select class="select-sm" name="priority" aria-label="优先级">
          <option value="中">中优先级</option>
          <option value="高">高优先级</option>
          <option value="低">低优先级</option>
        </select>
        <button class="btn btn-sm btn-primary" type="submit">添加</button>
      </form>

      <div class="table-toolbar">
        <div class="segmented">
          ${[
            ['today', '今天', counts.today],
            ['week', '本周', counts.week],
            ['all', '全部未完成', counts.all],
            ['done', '已完成', counts.done],
          ]
            .map(
              ([value, label, count]) =>
                `<button class="segment ${activeTab === value ? 'is-active' : ''}" type="button" data-task-tab="${value}">${label}<span>${count}</span></button>`
            )
            .join('')}
        </div>
        <div class="spacer"></div>
        <div class="search-box">
          ${icon('search', 14)}
          <input type="search" id="task-search" placeholder="搜索待办…" autocomplete="off" />
        </div>
      </div>

      <div class="task-page-list" id="task-page-list">
        ${
          filtered.length
            ? groups
                .map(
                  (group) => `<div class="task-group-title">${esc(group.label)}${group.count ? `<span class="count">${group.count}</span>` : ''}</div>
                    ${group.items.map((task) => taskItem(task)).join('')}`
                )
                .join('')
            : emptyState(
                'checkSquare',
                activeTab === 'done' ? '还没有完成的待办' : '这一栏清空了',
                activeTab === 'today' ? '今天没有待办，享受一段不被打断的时间。' : '可以添加一项新的待办，或切换到其他视图。',
                `<button class="btn btn-secondary btn-sm" type="button" data-new-task>${icon('plus', 13)} 新建待办</button>`
              )
        }
      </div>
      <div id="task-no-results" hidden>${emptyState('search', '没有找到匹配的待办', '换个关键词试试。')}</div>
      <div class="table-foot">
        <span>当前显示 <strong id="task-visible-count">${filtered.length}</strong> 项</span>
        <span>按截止日期与优先级排序</span>
      </div>
    </div>
  `;

  function mount(root) {
    root.querySelectorAll('[data-new-task]').forEach((btn) =>
      btn.addEventListener('click', () => openTaskForm())
    );
    root.querySelectorAll('[data-task-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.taskTab;
        document.dispatchEvent(new CustomEvent('shicai:refresh'));
      });
    });
    root.querySelector('#quick-task-form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      const raw = Object.fromEntries(new FormData(event.target).entries());
      if (!String(raw.title || '').trim()) return;
      createTask({
        title: String(raw.title).trim(),
        dueDate: raw.dueDate,
        priority: raw.priority,
      });
      toast('待办已添加');
      document.dispatchEvent(new CustomEvent('shicai:refresh'));
    });
    root.querySelectorAll('[data-toggle-task]').forEach((btn) => {
      btn.addEventListener('click', () => {
        toggleTask(btn.dataset.toggleTask);
        document.dispatchEvent(new CustomEvent('shicai:refresh'));
      });
    });
    root.querySelectorAll('[data-edit-task]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const task = taskById(btn.dataset.editTask);
        if (task) openTaskForm(task);
      });
    });
    root.querySelectorAll('[data-delete-task]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const task = taskById(btn.dataset.deleteTask);
        if (!task) return;
        const yes = await confirmDialog({
          title: '删除这项待办？',
          message: `「${task.title}」将被删除，此操作不可撤销。`,
          confirmLabel: '删除',
          danger: true,
        });
        if (!yes) return;
        deleteTask(task.id);
        toast('待办已删除');
        document.dispatchEvent(new CustomEvent('shicai:refresh'));
      });
    });
    root.querySelectorAll('[data-task-link]').forEach((chip) => {
      chip.addEventListener('click', (event) => {
        event.stopPropagation();
        const type = chip.dataset.linkType;
        const id = chip.dataset.taskLink;
        const routes = {
          candidate: `#/candidates?id=${id}`,
          job: `#/jobs?id=${id}`,
          interview: `#/interviews?id=${id}`,
          offer: `#/offers?id=${id}`,
          onboarding: `#/onboarding?id=${id}`,
        };
        if (routes[type]) go(routes[type]);
      });
    });
    const search = root.querySelector('#task-search');
    search?.addEventListener('input', () => {
      const q = search.value.trim().toLowerCase();
      let visible = 0;
      root.querySelectorAll('[data-task-row]').forEach((row) => {
        const show = !q || (row.dataset.search || '').includes(q);
        row.hidden = !show;
        if (show) visible += 1;
      });
      const list = root.querySelector('#task-page-list');
      const no = root.querySelector('#task-no-results');
      const count = root.querySelector('#task-visible-count');
      if (count) count.textContent = visible;
      if (no) no.hidden = visible > 0;
      if (list && visible === 0) list.hidden = true;
      if (list && visible > 0) list.hidden = false;
    });
  }

  return { html, mount };
}

function groupTasks(tasks, tab) {
  if (!tasks.length) return [];
  if (tab === 'done') {
    return [{ label: '已完成', count: tasks.length, items: tasks }];
  }
  const today = formatDateInput();
  const groups = new Map();
  const ensure = (key, label) => {
    if (!groups.has(key)) groups.set(key, { label, count: 0, items: [] });
    return groups.get(key);
  };
  for (const task of tasks) {
    const diff = daysUntil(`${task.dueDate}T23:59:59`);
    let key;
    let label;
    if (diff < 0) {
      key = 'overdue';
      label = '已逾期';
    } else if (task.dueDate === today) {
      key = 'today';
      label = '今天';
    } else if (diff === 1) {
      key = 'tomorrow';
      label = '明天';
    } else if (diff <= 7) {
      key = 'week';
      label = '未来七天';
    } else {
      key = 'later';
      label = '更晚';
    }
    const group = ensure(key, label);
    group.items.push(task);
    group.count += 1;
  }
  return [...groups.values()];
}

function taskItem(task) {
  const linked = getLinkedInfo(task);
  const overdue = isOverdueTask(task);
  const dueText =
    task.dueDate === formatDateInput()
      ? '今天'
      : task.dueDate === formatDateInput(addDays(new Date(), 1))
      ? '明天'
      : `${formatDate(task.dueDate)} ${weekdayCN(task.dueDate)}`;
  const searchable = `${task.title} ${task.note || ''} ${linked?.label || ''}`.toLowerCase();
  return `<article class="task-item ${task.done ? 'is-done' : ''}" data-task-row data-search="${esc(searchable)}">
    <button class="task-check ${task.done ? 'is-done' : ''}" type="button" data-toggle-task="${esc(task.id)}" aria-label="切换完成状态">${icon('check', 11)}</button>
    <div class="task-item-main">
      <div class="task-item-title">${esc(task.title)}</div>
      ${task.note ? `<div class="task-item-note">${esc(task.note)}</div>` : ''}
      <div class="task-item-meta">
        <span class="task-due ${overdue ? 'is-overdue' : ''}">${icon('calendar', 10)} ${overdue ? `已逾期 · ${dueText}` : dueText}${task.time ? ` ${esc(task.time)}` : ''}</span>
        <span class="task-priority ${task.priority === '高' ? 'high' : task.priority === '中' ? 'mid' : ''}">${esc(task.priority)}优先级</span>
        ${
          linked
            ? `<button class="task-link-chip" type="button" data-task-link="${esc(task.linkedId)}" data-link-type="${esc(
                task.linkedType
              )}">${icon(linked.icon, 10)}<span>${esc(linked.label)}</span></button>`
            : ''
        }
        ${task.done ? `<span>完成于 ${esc(relativeTime(task.doneAt))}</span>` : ''}
      </div>
    </div>
    <div class="task-actions">
      <button class="icon-btn" type="button" title="编辑" data-edit-task="${esc(task.id)}">${icon('edit', 14)}</button>
      <button class="icon-btn danger-hover" type="button" title="删除" data-delete-task="${esc(task.id)}">${icon('trash', 14)}</button>
    </div>
  </article>`;
}

function getLinkedInfo(task) {
  if (!task.linkedType || !task.linkedId) return null;
  if (task.linkedType === 'candidate') {
    const candidate = candidateById(task.linkedId);
    return candidate ? { label: `候选人 · ${candidate.name}`, icon: 'user' } : null;
  }
  if (task.linkedType === 'job') {
    const job = jobById(task.linkedId);
    return job ? { label: `职位 · ${job.title}`, icon: 'briefcase' } : null;
  }
  if (task.linkedType === 'interview') {
    const interview = interviewById(task.linkedId);
    if (!interview) return null;
    const app = applicationById(interview.applicationId);
    const candidate = candidateById(app?.candidateId);
    return { label: `面试 · ${candidate?.name || ''} ${interview.round}`, icon: 'calendar' };
  }
  if (task.linkedType === 'offer') {
    const offer = offerById(task.linkedId);
    if (!offer) return null;
    const app = applicationById(offer.applicationId);
    const candidate = candidateById(app?.candidateId);
    return { label: `Offer · ${candidate?.name || ''}`, icon: 'file-text' };
  }
  if (task.linkedType === 'onboarding') {
    const record = onboardingById(task.linkedId);
    if (!record) return null;
    const app = applicationById(record.applicationId);
    const candidate = candidateById(app?.candidateId);
    return { label: `入职 · ${candidate?.name || ''}`, icon: 'door' };
  }
  return null;
}
