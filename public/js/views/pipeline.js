import { icon } from '../icons.js';
import {
  avatar,
  badge,
  scorePill,
  emptyState,
  inlineEmpty,
  toast,
} from '../ui.js';
import {
  getState,
  getApplicationsForJob,
  getActiveApplications,
  getStageDurationDays,
  moveApplication,
  candidateById,
  jobById,
  applicationById,
} from '../store.js';
import {
  esc,
  stageLabel,
  stageIndex,
  avg,
  daysUntil,
} from '../utils.js';
import { PIPELINE } from '../data.js';
import { go } from '../actions.js';
import { openCandidateDetail } from './candidate-detail.js';

let searchTerm = '';

export function render({ params }) {
  const state = getState();
  const queryJobId = params.get('job');
  const jobs = state.jobs;
  if (!jobs.length) {
    return {
      html: `<div class="view pipeline-view">
        <header class="page-head"><div class="page-head-copy"><div class="eyebrow">PIPELINE</div><h1>招聘流程</h1><p class="subtitle">拖动候选人卡片，推进每一个招聘阶段。</p></div></header>
        ${emptyState(
          'kanban',
          '还没有职位可以推进',
          '先创建一个招聘职位，再把候选人加入流程，就能使用可视化看板。',
          `<button class="btn btn-primary" type="button" data-go-jobs>${icon('plus', 14)} 去创建职位</button>`
        )}
      </div>`,
      mount(root) {
        root.querySelector('[data-go-jobs]')?.addEventListener('click', () => go('#/jobs'));
      },
    };
  }

  const validQuery = jobs.find((job) => job.id === queryJobId);
  const defaultJob =
    validQuery ||
    jobs
      .filter((job) => job.status === '招聘中')
      .sort((a, b) => getApplicationsForJob(b.id).filter((app) => app.status === 'active').length - getApplicationsForJob(a.id).filter((app) => app.status === 'active').length)[0] ||
    jobs[0];
  const selectedJob = defaultJob;
  const jobApps = getApplicationsForJob(selectedJob.id);
  const activeJobApps = jobApps.filter((app) => app.status === 'active');
  const upComingInterviews = state.interviews.filter((interview) => {
    const app = applicationById(interview.applicationId);
    return (
      app?.jobId === selectedJob.id &&
      interview.status !== '已取消' &&
      new Date(interview.scheduledAt) >= new Date()
    );
  });
  const offers = state.offers.filter((offer) => {
    const app = applicationById(offer.applicationId);
    return app?.jobId === selectedJob.id && !['已拒绝', '已入职'].includes(offer.status);
  });
  const ended = jobApps.filter((app) => ['rejected', 'withdrawn'].includes(app.status));
  const avgDays = activeJobApps.length
    ? Math.round(avg(activeJobApps, (app) => getStageDurationDays(app)))
    : 0;
  const qualifiedJobs = [...jobs].sort((a, b) => {
    if (a.status !== b.status) return a.status === '招聘中' ? -1 : 1;
    return a.title.localeCompare(b.title, 'zh-CN');
  });
  const ai = searchTerm.trim().toLowerCase();

  const html = `
    <div class="view pipeline-view">
      <header class="page-head">
        <div class="page-head-copy">
          <div class="eyebrow">PIPELINE</div>
          <h1>招聘流程</h1>
          <p class="subtitle">拖动卡片推进阶段，点击候选人查看完整档案。让流程流动起来，而不是堆在待办里。</p>
        </div>
        <div class="page-head-actions">
          <button class="btn btn-secondary" type="button" data-add-candidate>${icon('user-plus', 14)} 添加候选人</button>
          <button class="btn btn-primary" type="button" data-view-job>${icon('briefcase', 14)} 职位详情</button>
        </div>
      </header>

      <div class="pipeline-toolbar">
        <select class="select-sm" id="pipeline-job-select" aria-label="选择职位">
          ${qualifiedJobs
            .map(
              (job) =>
                `<option value="${esc(job.id)}" ${job.id === selectedJob.id ? 'selected' : ''}>${esc(job.title)}${job.status !== '招聘中' ? `（${job.status}）` : ''}</option>`
            )
            .join('')}
        </select>
        <div class="search-box" style="min-width:190px">
          ${icon('search', 14)}
          <input type="search" id="pipeline-search" placeholder="搜索当前职位的候选人…" value="${esc(searchTerm)}" autocomplete="off" />
        </div>
        <div class="pipeline-stats">
          <div class="pipeline-stat"><strong>${activeJobApps.length}</strong> 人在流程</div>
          <div class="pipeline-stat"><strong>${avgDays}</strong> 天平均停留</div>
          <div class="pipeline-stat"><strong>${upComingInterviews.length}</strong> 场待面试</div>
          <div class="pipeline-stat"><strong>${offers.length}</strong> 份 Offer</div>
        </div>
      </div>

      <div class="pipeline-job-strip">
        <div>
          <span class="badge ${selectedJob.status === '招聘中' ? 'badge-green' : 'badge-gray'}">${esc(selectedJob.status)}</span>
          <strong>${esc(selectedJob.title)}</strong>
          <span class="muted small">${esc(selectedJob.department)} · ${esc(selectedJob.location)} · 招聘 ${selectedJob.headcount} 人</span>
        </div>
        <div class="pipeline-job-meta">
          ${selectedJob.targetDate ? `<span>${icon('target', 12)} 目标 ${esc(selectedJob.targetDate)}</span>` : ''}
          <span>${icon('users', 12)} ${jobApps.filter((app) => app.status === 'hired').length} 人已入职</span>
        </div>
      </div>

      <div class="board-wrap">
        <div class="pipeline-board" id="pipeline-board">
          ${PIPELINE.map((stage) => boardColumn(stage, activeJobApps, ai)).join('')}
        </div>
      </div>
      <div class="pipeline-legend">
        <span>${icon('grip', 12)} 拖动卡片推进阶段</span>
        <span>${icon('clock', 12)} 超过 7 天未推进会标记提醒</span>
        ${ended.length ? `<span style="margin-left:auto">${icon('x', 12)} ${ended.length} 段已结束流程</span>` : ''}
      </div>

      ${
        ended.length
          ? `<details class="pipeline-ended">
              <summary>已结束流程 <span>${ended.length}</span> ${icon('chevron-down', 13)}</summary>
              <div class="pipeline-ended-list">
                ${ended
                  .map((app) => {
                    const candidate = candidateById(app.candidateId);
                    return `<button class="ended-chip" type="button" data-ended-candidate="${esc(candidate?.id || '')}">
                      ${avatar(candidate?.name, candidate?.avatarColor, 'sm')}
                      <span><strong>${esc(candidate?.name || '候选人')}</strong><small>${esc(app.rejectReason || '已结束')}</small></span>
                      ${badge('已淘汰', 'red')}
                    </button>`;
                  })
                  .join('')}
              </div>
            </details>`
          : ''
      }
    </div>
  `;

  function mount(root) {
    root.querySelector('[data-add-candidate]')?.addEventListener('click', () =>
      import('../actions.js').then(({ openCandidateForm }) => openCandidateForm(null, { jobId: selectedJob.id }))
    );
    root.querySelector('[data-view-job]')?.addEventListener('click', () => go(`#/jobs?id=${selectedJob.id}`));
    const jobSelect = root.querySelector('#pipeline-job-select');
    jobSelect?.addEventListener('change', () => {
      searchTerm = '';
      go(`#/pipeline?job=${jobSelect.value}`);
    });
    const search = root.querySelector('#pipeline-search');
    search?.addEventListener('input', () => {
      searchTerm = search.value;
      filterCards(root, searchTerm);
    });
    filterCards(root, searchTerm);

    let dragged = null;
    root.querySelectorAll('[data-pipeline-card]').forEach((card) => {
      card.addEventListener('click', (event) => {
        if (card.dataset.dragged === '1') {
          card.dataset.dragged = '0';
          return;
        }
        openCandidateDetail(card.dataset.candidateId);
      });
      card.addEventListener('dragstart', (event) => {
        dragged = card;
        card.classList.add('is-dragging');
        card.dataset.dragged = '1';
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', card.dataset.applicationId);
      });
      card.addEventListener('dragend', () => {
        card.classList.remove('is-dragging');
        root.querySelectorAll('.column-body').forEach((body) => body.classList.remove('is-over'));
        setTimeout(() => {
          card.dataset.dragged = '0';
        }, 50);
      });
      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openCandidateDetail(card.dataset.candidateId);
        }
      });
    });

    root.querySelectorAll('[data-board-stage]').forEach((body) => {
      body.addEventListener('dragover', (event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        body.classList.add('is-over');
      });
      body.addEventListener('dragleave', (event) => {
        if (!body.contains(event.relatedTarget)) body.classList.remove('is-over');
      });
      body.addEventListener('drop', (event) => {
        event.preventDefault();
        body.classList.remove('is-over');
        if (!dragged) return;
        const applicationId = dragged.dataset.applicationId;
        const stage = body.dataset.boardStage;
        const app = applicationById(applicationId);
        if (!app || app.stage === stage) return;
        const previous = app.stage;
        const result = moveApplication(applicationId, stage);
        if (!result.ok) {
          toast(result.error || '移动失败', { type: 'error' });
          return;
        }
        toast(`已移动到「${stageLabel(stage)}」`, {
          type: 'success',
          action: {
            label: '撤销',
            onClick: () => {
              moveApplication(applicationId, previous, '撤销上一步移动');
              document.dispatchEvent(new CustomEvent('shicai:refresh'));
              toast('已撤销移动');
            },
          },
        });
        document.dispatchEvent(new CustomEvent('shicai:refresh'));
      });
    });

    root.querySelectorAll('[data-ended-candidate]').forEach((btn) => {
      btn.addEventListener('click', () => openCandidateDetail(btn.dataset.endedCandidate));
    });
  }

  return { html, mount };
}

function boardColumn(stage, apps, search) {
  const columnApps = apps
    .filter((app) => app.stage === stage.key)
    .sort((a, b) => {
      const scoreA = a.score || 0;
      const scoreB = b.score || 0;
      return scoreB - scoreA || new Date(b.updatedAt) - new Date(a.updatedAt);
    });
  return `<section class="board-column ${stage.key === 'hired' ? 'is-hired' : ''}">
    <header class="column-head" style="--stage-color:${stage.color}">
      <span class="column-swatch"></span>
      <span class="column-title">${esc(stage.label)}</span>
      <span class="column-count">${columnApps.length}</span>
      <span class="spacer"></span>
      <span class="column-hint">${esc(stage.key === 'screening' ? '待处理' : stage.key === 'hired' ? '已完成' : '')}</span>
    </header>
    <div class="column-body" data-board-stage="${stage.key}">
      ${
        columnApps.length
          ? columnApps.map((app) => candidateCard(app, search)).join('')
          : `<div class="column-empty">${search ? '没有匹配的候选人' : '拖动候选人来这里'}</div>`
      }
    </div>
  </section>`;
}

function candidateCard(app, search) {
  const candidate = candidateById(app.candidateId);
  if (!candidate) return '';
  const days = getStageDurationDays(app);
  const stale = days > 7 && !['hired', 'offer', 'onboarding'].includes(app.stage);
  const matches =
    !search ||
    `${candidate.name} ${candidate.currentCompany} ${candidate.currentTitle} ${(candidate.tags || []).join(' ')}`
      .toLowerCase()
      .includes(search.toLowerCase());
  const score = app.score || null;
  return `<article class="candidate-card" draggable="true" tabindex="0" role="button" data-pipeline-card data-application-id="${esc(
    app.id
  )}" data-candidate-id="${esc(candidate.id)}" ${matches ? '' : 'hidden'}>
    <div class="candidate-card-top">
      ${avatar(candidate.name, candidate.avatarColor, 'sm', { starred: candidate.starred })}
      <div class="candidate-card-copy">
        <div class="candidate-card-name">${esc(candidate.name)}${candidate.starred ? `<span class="starred">${icon('star-filled', 10)}</span>` : ''}</div>
        <div class="candidate-card-role">${esc(candidate.currentTitle || '—')}${candidate.currentCompany ? ` · ${esc(candidate.currentCompany)}` : ''}</div>
      </div>
      ${score ? scorePill(score, true) : ''}
    </div>
    <div class="candidate-card-job">${icon('briefcase', 9)}<span>${esc(applicationJobTitle(app))}</span></div>
    <div class="candidate-card-meta">
      ${(candidate.tags || []).slice(0, 2).map((tag) => `<span class="tag">${esc(tag)}</span>`).join('')}
      <span class="candidate-card-source">${esc(app.source || candidate.source || '')}</span>
    </div>
    <div class="candidate-card-foot">
      <span class="${stale ? 'overdue' : ''}">${stale ? icon('clock', 10) : ''} ${days} 天</span>
      <span class="dot-sep"></span>
      <span>${app.interviewCount || getState().interviews.filter((i) => i.applicationId === app.id).length} 场面试</span>
      <span class="grip">${icon('grip', 12)}</span>
    </div>
  </article>`;
}

function applicationJobTitle(app) {
  return jobById(app.jobId)?.title || '';
}

function filterCards(root, query) {
  const q = String(query || '').trim().toLowerCase();
  let total = 0;
  root.querySelectorAll('[data-pipeline-card]').forEach((card) => {
    const haystack = card.dataset.search || card.textContent.toLowerCase();
    const show = !q || haystack.includes(q);
    card.hidden = !show;
    if (show) total += 1;
  });
  return total;
}
