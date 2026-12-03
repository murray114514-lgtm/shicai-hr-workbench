import { icon } from '../icons.js';
import {
  openDrawer,
  openModal,
  toast,
  badge,
  priorityBadge,
  priorityDot,
  stageBadge,
  progressBar,
  emptyState,
  inlineEmpty,
  avatar,
  formField,
  confirmDialog,
} from '../ui.js';
import {
  getState,
  getApplicationsForJob,
  getJobHiredCount,
  getJobDraftCandidatesCount,
  getOpenJobs,
  candidateById,
  applicationById,
  addApplication,
  updateJob,
} from '../store.js';
import {
  esc,
  formatDate,
  formatDateWithWeek,
  relativeTime,
  daysUntil,
  stageIndex,
  pct,
  sum,
} from '../utils.js';
import { PIPELINE } from '../data.js';
import { openJobForm, openCandidateForm, go } from '../actions.js';

let currentStatusFilter = '招聘中';

export function render({ params }) {
  const state = getState();
  const queryId = params.get('id');
  const jobs = state.jobs;
  const openJobs = jobs.filter((job) => job.status === '招聘中');
  const counts = {
    在招: openJobs.length,
    全部: jobs.length,
    暂停: jobs.filter((job) => job.status === '暂停').length,
    已关闭: jobs.filter((job) => job.status === '已关闭').length,
  };
  const totalHc = sum(openJobs, (job) => Number(job.headcount) || 0);
  const hired = openJobs.reduce((acc, job) => acc + getJobHiredCount(job.id), 0);
  const active = openJobs.reduce((acc, job) => acc + getJobDraftCandidatesCount(job.id), 0);
  const avgDays = averageTimeToHire();

  const html = `
    <div class="view jobs-view">
      <header class="page-head">
        <div class="page-head-copy">
          <div class="eyebrow">REQUISITIONS</div>
          <h1>职位管理</h1>
          <p class="subtitle">每一个职位都是一份清晰的邀请。定义需求、跟踪进度，把合适的人带到对的团队。</p>
        </div>
        <div class="page-head-actions">
          <button class="btn btn-secondary" type="button" data-open-pipeline>${icon('kanban', 15)} 流程看板</button>
          <button class="btn btn-primary" type="button" data-new-job>${icon('plus', 15)} 新建职位</button>
        </div>
      </header>

      <div class="summary-strip">
        <div class="summary-cell"><span>在招职位</span><strong>${openJobs.length}<small> 个</small></strong></div>
        <div class="summary-cell"><span>开放 HC</span><strong>${totalHc}<small> 人</small></strong></div>
        <div class="summary-cell"><span>流程中候选人</span><strong>${active}<small> 人</small></strong></div>
        <div class="summary-cell"><span>已入职 / 平均周期</span><strong>${hired}<small> 人 · ${avgDays ? `${avgDays} 天` : '—'}</small></strong></div>
      </div>

      <div class="table-toolbar">
        <div class="segmented" id="job-status-filter">
          ${[
            ['招聘中', '在招', counts['在招']],
            ['全部', '全部', counts['全部']],
            ['暂停', '暂停', counts['暂停']],
            ['已关闭', '已关闭', counts['已关闭']],
          ]
            .map(
              ([value, label, count]) =>
                `<button class="segment ${value === currentStatusFilter ? 'is-active' : ''}" type="button" data-status="${value}">${label}<span>${count}</span></button>`
            )
            .join('')}
        </div>
        <div class="spacer"></div>
        <div class="search-box">
          ${icon('search', 14)}
          <input type="search" id="job-search" placeholder="搜索职位、部门…" autocomplete="off" />
        </div>
        <select class="select-sm" id="job-dept-filter" aria-label="按部门筛选">
          <option value="">全部部门</option>
          ${[...new Set(jobs.map((job) => job.department).filter(Boolean))]
            .map((dept) => `<option value="${esc(dept)}">${esc(dept)}</option>`)
            .join('')}
        </select>
        <select class="select-sm" id="job-priority-filter" aria-label="按优先级筛选">
          <option value="">全部优先级</option>
          <option value="高">高优先级</option>
          <option value="中">中优先级</option>
          <option value="低">低优先级</option>
        </select>
      </div>

      ${
        jobs.length
          ? `<div class="job-grid" id="job-grid">
              ${jobs.map((job) => jobCard(job)).join('')}
            </div>
            <div id="job-no-results" hidden>${emptyState('search', '没有找到匹配的职位', '换个关键词，或调整筛选条件。', '', '')}</div>`
          : emptyState(
              'briefcase',
              '从第一个职位开始',
              '把岗位职责、要求和目标到岗时间写清楚，后续的筛选与沟通会顺畅很多。',
              `<button class="btn btn-primary" type="button" data-new-job>${icon('plus', 15)} 新建职位</button>`
            )
      }
      <div class="table-foot">
        <span>显示 <strong id="job-visible-count">${jobs.length}</strong> 个职位</span>
        <span>数据保存在本机 · 最近更新 ${esc(relativeTime(state.meta.updatedAt || state.meta.savedAt))}</span>
      </div>
    </div>
  `;

  function mount(root) {
    root.querySelectorAll('[data-new-job]').forEach((btn) =>
      btn.addEventListener('click', () => openJobForm())
    );
    root.querySelectorAll('[data-open-pipeline]').forEach((btn) =>
      btn.addEventListener('click', () => go('#/pipeline'))
    );
    root.querySelectorAll('[data-open-job]').forEach((card) => {
      card.addEventListener('click', (event) => {
        if (event.target.closest('[data-edit-job]')) return;
        go(`#/jobs?id=${card.dataset.openJob}`);
      });
    });
    root.querySelectorAll('[data-edit-job]').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        const job = getState().jobs.find((item) => item.id === btn.dataset.editJob);
        if (job) openJobForm(job);
      });
    });

    const search = root.querySelector('#job-search');
    const dept = root.querySelector('#job-dept-filter');
    const priority = root.querySelector('#job-priority-filter');
    const applyFilter = () => {
      const q = search.value.trim().toLowerCase();
      const deptValue = dept.value;
      const priorityValue = priority.value;
      let visible = 0;
      root.querySelectorAll('[data-job-card]').forEach((card) => {
        const matchesStatus =
          currentStatusFilter === '全部' || card.dataset.status === currentStatusFilter;
        const haystack = card.dataset.search || '';
        const matchesQuery = !q || haystack.includes(q);
        const matchesDept = !deptValue || card.dataset.department === deptValue;
        const matchesPriority = !priorityValue || card.dataset.priority === priorityValue;
        const show = matchesStatus && matchesQuery && matchesDept && matchesPriority;
        card.hidden = !show;
        if (show) visible += 1;
      });
      const countEl = root.querySelector('#job-visible-count');
      if (countEl) countEl.textContent = visible;
      const noResults = root.querySelector('#job-no-results');
      if (noResults) noResults.hidden = visible > 0;
    };
    root.querySelectorAll('[data-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        currentStatusFilter = btn.dataset.status;
        root.querySelectorAll('[data-status]').forEach((b) => b.classList.toggle('is-active', b === btn));
        applyFilter();
      });
    });
    search?.addEventListener('input', applyFilter);
    dept?.addEventListener('change', applyFilter);
    priority?.addEventListener('change', applyFilter);
    applyFilter();

    if (queryId) {
      const job = getState().jobs.find((item) => item.id === queryId);
      if (job) openJobDetail(job.id);
    }
  }

  return { html, mount };
}

function jobCard(job) {
  const apps = getApplicationsForJob(job.id);
  const active = apps.filter((app) => app.status === 'active' && app.stage !== 'hired').length;
  const hired = apps.filter((app) => app.status === 'hired').length;
  const progress = job.headcount ? Math.min(100, Math.round((hired / job.headcount) * 100)) : 0;
  const days = job.targetDate ? daysUntil(`${job.targetDate}T23:59:59`) : null;
  return `<article class="job-card ${job.status !== '招聘中' ? 'is-closed' : ''}" data-open-job="${esc(job.id)}" data-job-card data-status="${esc(
    job.status
  )}" data-department="${esc(job.department)}" data-priority="${esc(job.priority)}" data-search="${esc(
    `${job.title} ${job.department} ${job.location} ${(job.tags || []).join(' ')}`.toLowerCase()
  )}" tabindex="0" role="button">
    <div class="job-card-top">
      <div>
        <div class="job-card-title">${esc(job.title)}</div>
        <div class="job-card-dept">${icon('building', 11)} ${esc(job.department || '未设置部门')} <span class="dot-sep"></span>${esc(
          job.location || '地点待定'
        )}</div>
      </div>
      <div class="job-card-headright">
        ${priorityBadge(job.priority)}
        <button class="icon-btn job-card-more" type="button" title="编辑职位" data-edit-job="${esc(job.id)}">${icon(
          'edit',
          14
        )}</button>
      </div>
    </div>
    <div class="job-salary">${job.salaryMin || '—'}-${job.salaryMax || '—'}K <span>· ${job.salaryMonths || 13} 薪</span></div>
    <div class="job-card-tags">${(job.tags || [])
      .slice(0, 3)
      .map((tag) => `<span class="tag">${esc(tag)}</span>`)
      .join('')}</div>
    <div class="job-card-progress">
      <div class="job-progress-labels">
        <span><strong>${hired}</strong> / ${job.headcount} 已入职</span>
        <span>${active} 人流程中</span>
      </div>
      ${progressBar(hired, job.headcount || 1, job.status === '招聘中' ? 'green' : 'gold')}
    </div>
    <div class="job-card-foot">
      <span class="owner"><i class="owner-dot"></i>${esc(job.owner || '未分配')}</span>
      <span>${job.status === '招聘中' ? (days === null ? '未设目标' : days < 0 ? `已超期 ${Math.abs(days)} 天` : `${days} 天后到岗目标`) : job.status}</span>
    </div>
  </article>`;
}

function averageTimeToHire() {
  const hired = getState().applications.filter((app) => app.status === 'hired' && app.hiredAt && app.appliedAt);
  if (!hired.length) return null;
  const days = hired.map(
    (app) => (new Date(app.hiredAt) - new Date(app.appliedAt)) / 86400000
  );
  return Math.round(days.reduce((a, b) => a + b, 0) / days.length);
}

export function openJobDetail(jobId) {
  const job = getState().jobs.find((item) => item.id === jobId);
  if (!job) return;
  const apps = getApplicationsForJob(job.id).sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    return stageIndex(b.stage) - stageIndex(a.stage);
  });
  const active = apps.filter((app) => app.status === 'active' && app.stage !== 'hired').length;
  const hired = apps.filter((app) => app.status === 'hired').length;
  const rejected = apps.filter((app) => app.status === 'rejected').length;
  const targetDays = job.targetDate ? daysUntil(`${job.targetDate}T23:59:59`) : null;

  const drawer = openDrawer({
    title: job.title,
    subtitle: `${job.department || '未设置部门'} · ${job.location || '地点待定'}`,
    eyebrow: 'REQUISITION',
    size: 'lg',
    headExtra: `<button class="icon-btn" type="button" title="编辑职位" data-edit-job>${icon('edit', 17)}</button>`,
    content: `
      <div class="job-detail-head">
        <div class="job-detail-title-row">
          <div style="display:flex;gap:7px;flex-wrap:wrap">${badge(job.status, null, true)} ${priorityBadge(
            job.priority
          )} ${badge(`${job.employmentType || '全职'} · ${job.workMode || ''}`, 'gray')}</div>
        </div>
        <div class="job-detail-meta">
          <span>${icon('map-pin', 13)} ${esc(job.location || '地点待定')}</span>
          <span>${icon('users', 13)} 招聘 ${job.headcount} 人</span>
          <span>${icon('user', 13)} 负责人 ${esc(job.owner || '—')}</span>
          <span>${icon('clock', 13)} ${
            job.status === '招聘中'
              ? targetDays < 0
                ? `<span style="color:var(--coral)">已超目标 ${Math.abs(targetDays)} 天</span>`
                : `${targetDays} 天后到岗目标`
              : '已停止招聘'
          }</span>
        </div>
        <div class="job-salary" style="font-size:16px;margin-top:12px">${job.salaryMin || '—'}-${job.salaryMax || '—'}K <span>· ${job.salaryMonths || 13} 薪 · ${esc(job.level || '职级面议')}</span></div>
      </div>
      <div class="job-stats">
        <div class="job-stat"><span>开放 HC</span><strong>${job.headcount}</strong></div>
        <div class="job-stat"><span>流程中</span><strong>${active}</strong></div>
        <div class="job-stat"><span>已入职</span><strong>${hired}</strong></div>
        <div class="job-stat"><span>已淘汰</span><strong>${rejected}</strong></div>
      </div>
      <div class="profile-section">
        <div class="profile-section-title">岗位职责</div>
        <p class="job-description">${esc(job.description || '暂未填写职位描述。')}</p>
      </div>
      <div class="profile-section">
        <div class="profile-section-title">任职要求</div>
        ${
          job.requirements?.length
            ? `<ul class="job-requirements">${job.requirements.map((req) => `<li>${esc(req)}</li>`).join('')}</ul>`
            : '<p class="muted small">暂未填写任职要求。</p>'
        }
      </div>
      <div class="profile-section">
        <div class="profile-section-title">标签</div>
        <div class="tag-list">${(job.tags || []).map((tag) => `<span class="tag">${esc(tag)}</span>`).join('') || '<span class="muted small">—</span>'}</div>
      </div>
      <div class="profile-section">
        <div class="profile-section-title">该职位的候选人 <span>${apps.length} 人</span></div>
        ${
          apps.length
            ? `<div class="job-applicant-list">${apps
                .map((app) => {
                  const candidate = candidateById(app.candidateId);
                  return `<div class="job-applicant" data-candidate-id="${esc(candidate?.id || '')}">
                    ${avatar(candidate?.name, candidate?.avatarColor, 'sm')}
                    <div class="job-applicant-info">
                      <div class="job-applicant-name">${esc(candidate?.name || '未知候选人')}</div>
                      <div class="job-applicant-meta">${esc(candidate?.currentTitle || '')}${candidate?.currentCompany ? ` @ ${esc(candidate.currentCompany)}` : ''} · ${esc(
                        relativeTime(app.updatedAt)
                      )}更新</div>
                    </div>
                    ${app.status === 'rejected' ? badge('已淘汰', 'red') : stageBadge(app.stage)}
                    ${icon('chevron-right', 13)}
                  </div>`;
                })
                .join('')}</div>`
            : inlineEmpty('还没有候选人', '从人才库添加，或直接录入一个新候选人。')
        }
      </div>
      ${job.closedReason ? `<div class="inline-note" style="margin-top:12px">关闭原因：${esc(job.closedReason)}</div>` : ''}
      <div class="offer-actions" style="margin-top:18px;padding-top:14px;border-top:1px solid var(--line)">
        <button class="btn btn-sm btn-primary" type="button" data-add-candidate>${icon('user-plus', 13)} 添加候选人</button>
        <button class="btn btn-sm btn-secondary" type="button" data-from-pool>${icon('users', 13)} 从人才库添加</button>
        <button class="btn btn-sm btn-ghost" type="button" data-view-pipeline>${icon('kanban', 13)} 查看流程看板</button>
        <div class="spacer"></div>
        ${
          job.status === '招聘中'
            ? `<button class="btn btn-sm btn-ghost" type="button" data-pause-job>${icon('pause', 13)} 暂停招聘</button>
               <button class="btn btn-sm btn-outline-danger" type="button" data-close-job>关闭职位</button>`
            : `<button class="btn btn-sm btn-secondary" type="button" data-restart-job>重新开启</button>`
        }
      </div>
    `,
    onMount(panel, layer) {
      const close = () => {
        if (location.hash.includes('?id=')) {
          history.replaceState(null, '', '#/jobs');
        }
        layer.close();
      };
      panel.querySelector('[data-edit-job]')?.addEventListener('click', () => openJobForm(job));
      panel.querySelector('[data-add-candidate]')?.addEventListener('click', () => {
        close();
        setTimeout(() => openCandidateForm(null, { jobId: job.id }), 180);
      });
      panel.querySelector('[data-from-pool]')?.addEventListener('click', () => {
        openExistingCandidatePicker(job.id);
      });
      panel.querySelector('[data-view-pipeline]')?.addEventListener('click', () => {
        layer.close();
        setTimeout(() => go(`#/pipeline?job=${job.id}`), 180);
      });
      panel.querySelectorAll('[data-candidate-id]').forEach((row) => {
        row.addEventListener('click', () => {
          if (!row.dataset.candidateId) return;
          close();
          setTimeout(() => go(`#/candidates?id=${row.dataset.candidateId}`), 180);
        });
      });
      panel.querySelector('[data-pause-job]')?.addEventListener('click', async () => {
        const yes = await confirmDialog({
          title: '暂停招聘这个职位？',
          message: '职位会从「在招」列表中移出，但已有候选人和流程记录会完整保留。',
          confirmLabel: '暂停招聘',
        });
        if (!yes) return;
        updateJob(job.id, { status: '暂停' });
        toast('职位已暂停');
        close();
        setTimeout(() => document.dispatchEvent(new CustomEvent('shicai:refresh')), 30);
      });
      panel.querySelector('[data-restart-job]')?.addEventListener('click', () => {
        updateJob(job.id, { status: '招聘中' });
        toast('职位已重新开启');
        close();
        setTimeout(() => document.dispatchEvent(new CustomEvent('shicai:refresh')), 30);
      });
      panel.querySelector('[data-close-job]')?.addEventListener('click', async () => {
        const yes = await confirmDialog({
          title: '关闭这个职位？',
          message: '关闭后不再接收新的流程推进，但历史候选人、面试与 Offer 数据都会保留。',
          confirmLabel: '关闭职位',
          danger: true,
          hint: '你之后仍可以重新开启该职位。',
        });
        if (!yes) return;
        updateJob(job.id, { status: '已关闭', closedReason: '手动关闭' });
        toast('职位已关闭');
        close();
        setTimeout(() => document.dispatchEvent(new CustomEvent('shicai:refresh')), 30);
      });
      layer.onClose = () => {
        if (location.hash.includes('?id=')) history.replaceState(null, '', '#/jobs');
      };
    },
  });
  return drawer;
}

function openExistingCandidatePicker(jobId) {
  const state = getState();
  const existingActive = new Set(
    state.applications
      .filter((app) => app.jobId === jobId && app.status === 'active')
      .map((app) => app.candidateId)
  );
  const available = state.candidates.filter((candidate) => !existingActive.has(candidate.id));
  if (!available.length) {
    toast('人才库中的候选人都已在该职位流程中', { type: 'info' });
    return;
  }
  openModal({
    title: '从人才库添加',
    subtitle: '把已有候选人加入这个职位的招聘流程。',
    eyebrow: 'ADD FROM TALENT POOL',
    size: 'sm',
    content: `
      <form id="pick-candidate-form" class="form-stack">
        ${formField({
          label: '选择候选人',
          name: 'candidateId',
          type: 'select',
          required: true,
          options: available
            .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'))
            .map((candidate) => ({
              value: candidate.id,
              label: `${candidate.name} · ${candidate.currentTitle || '—'}${candidate.currentCompany ? ` @ ${candidate.currentCompany}` : ''}`,
            })),
        })}
        ${formField({
          label: '初始阶段',
          name: 'stage',
          type: 'select',
          value: 'screening',
          options: PIPELINE.slice(0, 6).map((stage) => ({ value: stage.key, label: stage.label })),
        })}
        <div class="inline-note">${icon('info', 13)} 候选人已有的其他职位流程不会受到影响。</div>
      </form>
    `,
    footer: `<button class="btn btn-ghost" type="button" data-cancel>取消</button><button class="btn btn-primary" type="submit" form="pick-candidate-form">加入流程</button>`,
    onMount(modal, layer) {
      modal.querySelector('[data-cancel]').addEventListener('click', () => layer.close());
      modal.querySelector('#pick-candidate-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const raw = Object.fromEntries(new FormData(event.target).entries());
        const result = addApplication({ candidateId: raw.candidateId, jobId, stage: raw.stage });
        if (!result.ok) {
          toast(result.error, { type: 'error' });
          return;
        }
        toast('已加入职位流程');
        layer.close();
        setTimeout(() => document.dispatchEvent(new CustomEvent('shicai:refresh')), 30);
      });
    },
  });
}
