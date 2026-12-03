import { icon } from '../icons.js';
import {
  avatar,
  badge,
  stageBadge,
  scorePill,
  emptyState,
  inlineEmpty,
  progressBar,
} from '../ui.js';
import {
  getState,
  getOpenJobs,
  getActiveApplications,
  getApplicationCountsByStage,
  getJobHiredCount,
  getJobDraftCandidatesCount,
  getTodayTasks,
  getOpenTasks,
  getAttentionItems,
  getInterviewsNeedingFeedback,
  toggleTask,
  getApplicationScore,
  applicationById,
  candidateById,
  jobById,
} from '../store.js';
import {
  esc,
  greeting,
  formatDateWithWeek,
  weekdayCN,
  formatTime,
  formatDate,
  relativeTime,
  stageMeta,
  stageLabel,
  stageIndex,
  isPast,
  daysUntil,
  sum,
  pct,
  formatDateInput,
} from '../utils.js';
import { PIPELINE, AVATAR_COLORS } from '../data.js';
import { openJobForm, openInterviewForm, go } from '../actions.js';

export function render() {
  const state = getState();
  const settings = state.settings;
  const now = new Date();
  const openJobs = getOpenJobs();
  const activeApps = getActiveApplications();
  const hiredApps = state.applications.filter((app) => app.status === 'hired');
  const todayInterviews = state.interviews
    .filter((interview) => {
      const date = new Date(interview.scheduledAt);
      return (
        interview.status !== '已取消' &&
        date.getFullYear() === now.getFullYear() &&
        date.getMonth() === now.getMonth() &&
        date.getDate() === now.getDate()
      );
    })
    .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  const pendingFeedback = getInterviewsNeedingFeedback();
  const todayTasks = getTodayTasks().sort((a, b) => (a.time || '23:59').localeCompare(b.time || '23:59'));
  const openTasks = getOpenTasks().sort((a, b) => {
    if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
    return (a.time || '23:59').localeCompare(b.time || '23:59');
  });
  const weekStart = new Date(now);
  const day = weekStart.getDay() || 7;
  weekStart.setDate(weekStart.getDate() - day + 1);
  weekStart.setHours(0, 0, 0, 0);
  const weekEnd = new Date(weekStart);
  weekEnd.setDate(weekEnd.getDate() + 7);
  const weekInterviews = state.interviews.filter((interview) => {
    const d = new Date(interview.scheduledAt);
    return d >= weekStart && d < weekEnd && interview.status !== '已取消';
  });
  const openOffers = state.offers.filter((offer) => ['审批中', '已发出', '已接受'].includes(offer.status));
  const waitingOffers = state.offers.filter((offer) => offer.status === '已发出');
  const totalHeadcount = sum(openJobs, (job) => Number(job.headcount) || 0);
  const newThisWeek = state.candidates.filter((candidate) => {
    const d = new Date(candidate.createdAt);
    return d >= weekStart && d < weekEnd;
  }).length;
  const isFirstRun = state.jobs.length === 0 && state.candidates.length === 0;

  const attention = getAttentionItems();

  // 今日焦点：待反馈 > 待面试 > 高优待办 > 空
  let focus = null;
  const overdueFeedback = pendingFeedback[0];
  if (overdueFeedback) {
    const app = applicationById(overdueFeedback.applicationId);
    const candidate = candidateById(app?.candidateId);
    focus = {
      label: '优先处理',
      title: `填写 ${candidate?.name || '候选人'} 的${overdueFeedback.round}反馈`,
      meta: `${jobById(app?.jobId)?.title || ''} · 面试已结束`,
      route: `#/interviews?id=${overdueFeedback.id}`,
      cta: '去填写反馈',
    };
  } else if (todayInterviews.find((item) => !isPast(item.scheduledAt))) {
    const interview = todayInterviews.find((item) => !isPast(item.scheduledAt));
    const app = applicationById(interview.applicationId);
    const candidate = candidateById(app?.candidateId);
    focus = {
      label: '下一场面试',
      title: `${candidate?.name || '候选人'} · ${interview.round}`,
      meta: `${formatTime(interview.scheduledAt)} · ${interview.interviewer}`,
      route: `#/interviews?id=${interview.id}`,
      cta: '查看面试安排',
    };
  } else if (openTasks.find((task) => task.priority === '高')) {
    const task = openTasks.find((item) => item.priority === '高');
    focus = {
      label: '今日焦点',
      title: task.title,
      meta: `${task.dueDate === formatDateInput() ? '今天' : '近期'} · ${task.priority}优先级`,
      route: '#/tasks',
      cta: '打开待办',
    };
  } else if (isFirstRun) {
    focus = {
      label: '开始使用',
      title: '创建第一个招聘职位',
      meta: '先定义「要找谁」，再开始收集候选人。',
      route: '#/jobs',
      cta: '新建职位',
    };
  } else {
    focus = {
      label: '今日焦点',
      title: '先把今天最重要的一件事写下来',
      meta: '清晰的小步，比忙碌更接近结果。',
      route: '#/tasks',
      cta: '记录一项待办',
    };
  }

  const heroSelections = [];
  if (todayInterviews.length) heroSelections.push(`${todayInterviews.length} 场面试`);
  if (todayTasks.length) heroSelections.push(`${todayTasks.length} 项待办`);
  if (pendingFeedback.length) heroSelections.push(`${pendingFeedback.length} 份反馈待填写`);
  const heroSummary = isFirstRun
    ? '欢迎来到你的私人招聘工作台。先建一个职位，再把候选人加入流程，剩下的交给这里。'
    : heroSelections.length
    ? `今天有 ${heroSelections.join('、')}。${focus.label === '优先处理' ? '先从最影响候选人体验的一件事开始。' : '按自己的节奏，一件一件来。'}`
    : '今天没有紧急安排。很适合整理人才库，或给久未联系的候选人发一句问候。';

  const weekGoalPct = Math.min(
    100,
    Math.round((weekInterviews.length / (settings.weeklyInterviewGoal || 6)) * 100)
  );

  const counts = PIPELINE.map((stage, index) => {
    const reached = [...activeApps, ...hiredApps].filter(
      (app) => app.status !== 'rejected' && stageIndex(app.stage) >= index
    ).length;
    return reached;
  });
  const funnelBase = counts[0] || 0;
  const funnelRows = PIPELINE.map((stage, index) => {
    const count = counts[index];
    const width = funnelBase ? Math.max(2, (count / funnelBase) * 100) : 0;
    const rate = index === 0 ? (count ? '100%' : '—') : counts[index - 1] ? `${pct(count, counts[index - 1])}%` : '—';
    return `<div class="funnel-row">
      <span class="funnel-name">${esc(stage.label)}</span>
      <div class="funnel-track"><div class="funnel-fill" style="--stage-color:${stage.color};width:${width}%"></div></div>
      <span class="funnel-value">${count}</span>
      <span class="funnel-rate">${rate}</span>
    </div>`;
  }).join('');
  const overallRate = funnelBase ? pct(counts[5], counts[0]) : 0;

  // 来源分布
  const sourceCounts = {};
  for (const app of [...activeApps, ...hiredApps]) {
    const source = app.source || '其他';
    sourceCounts[source] = (sourceCounts[source] || 0) + 1;
  }
  const sourceEntries = Object.entries(sourceCounts).sort((a, b) => b[1] - a[1]);
  const sourceTotal = sum(sourceEntries, (entry) => entry[1]);
  const palette = ['#1d4b3b', '#d56147', '#b4833c', '#557191', '#806d98', '#8a938a'];
  let current = 0;
  const gradientParts = [];
  sourceEntries.slice(0, 5).forEach(([name, count], index) => {
    const start = current;
    current += (count / sourceTotal) * 100;
    gradientParts.push(`${palette[index]} ${start}% ${current}%`);
  });
  if (current < 100) gradientParts.push(`#c9c6bb ${current}% 100%`);
  const donutBackground = sourceTotal ? `conic-gradient(${gradientParts.join(', ')})` : '#eeeae0';

  const upcomingJobs = [...openJobs]
    .sort((a, b) => {
      const priority = { 高: 0, 中: 1, 低: 2 };
      return (priority[a.priority] ?? 3) - (priority[b.priority] ?? 3);
    })
    .slice(0, 5);

  const taskRows = openTasks.slice(0, 6);
  const thisWeekTasks = todayTasks.length;

  const html = `
    <div class="view dashboard-view ${isFirstRun ? 'is-first-run' : ''}">
      <section class="dashboard-hero">
        <div class="hero-copy">
          <div class="hero-date"><span>${esc(formatDateWithWeek(now))}</span><span class="line"></span><span>${esc(settings.company || '我的招聘台')}</span></div>
          <h1>${esc(greeting(now))}，${esc(shortName(settings.hrName))}。</h1>
          <p class="hero-sub">${esc(heroSummary)}</p>
          <div class="hero-actions">
            <button class="btn btn-hero btn-sm" type="button" data-hero-focus>${esc(focus.cta)} ${icon('arrow-right', 13)}</button>
            <button class="btn btn-hero-ghost btn-sm" type="button" data-hero-interview>${icon('calendar-plus', 13)} 安排面试</button>
            <button class="btn btn-hero-ghost btn-sm" type="button" data-hero-job>${icon('plus', 13)} 新建职位</button>
          </div>
        </div>
        <div class="hero-focus">
          <div class="focus-label">${esc(focus.label)}</div>
          <div class="focus-title">${esc(focus.title)}</div>
          <div class="focus-meta">${esc(focus.meta)}</div>
          <div class="focus-progress">
            <div class="focus-progress-labels"><span>本周面试目标</span><strong>${weekInterviews.length} / ${settings.weeklyInterviewGoal || 6}</strong></div>
            <div class="focus-track"><span style="width:${weekGoalPct}%"></span></div>
          </div>
          <button class="focus-link" type="button" data-hero-focus>${esc(focus.cta)} ${icon('arrow-up-right', 11)}</button>
        </div>
      </section>

      ${
        isFirstRun
          ? `<section class="first-run-panel">
              <div class="first-run-intro">
                <div class="eyebrow">START HERE</div>
                <h2>把招聘台搭起来，只需要三步</h2>
                <p>拾才按真实招聘流程设计，不要求你先学习一套复杂系统。从第一个职位开始，数据会自己长成一条清晰的招聘链路。</p>
                <div class="first-run-actions">
                  <button class="btn btn-primary" type="button" data-first-job>${icon('plus', 15)} 创建第一个职位</button>
                  <button class="btn btn-secondary" type="button" data-first-candidate>${icon('user-plus', 14)} 先添加候选人</button>
                </div>
              </div>
              <div class="first-run-steps">
                <div class="first-run-step"><span class="first-run-num">01</span><div><strong>定义职位</strong><small>JD、HC、薪资范围与目标到岗时间</small></div></div>
                <div class="first-run-step"><span class="first-run-num">02</span><div><strong>收集人才</strong><small>录入候选人、上传简历，或从 CSV 批量导入</small></div></div>
                <div class="first-run-step"><span class="first-run-num">03</span><div><strong>推进流程</strong><small>在流程看板中拖拽推进，直到 Offer 与入职</small></div></div>
              </div>
            </section>`
          : ''
      }

      <section class="metric-grid">
        <button class="metric-card" type="button" data-jump="#/jobs">
          <span class="metric-icon">${icon('briefcase', 17)}</span>
          <span class="metric-copy">
            <span class="metric-label">在招职位 <span class="faint">${openJobs.length} 个</span></span>
            <span class="metric-value">${totalHeadcount}<small>个 HC</small></span>
            <span class="metric-foot">${openJobs.filter((job) => job.priority === '高').length} 个高优先级职位</span>
          </span>
        </button>
        <button class="metric-card" type="button" data-jump="#/pipeline">
          <span class="metric-icon gold">${icon('users', 17)}</span>
          <span class="metric-copy">
            <span class="metric-label">流程中候选人 <span class="faint">进行中</span></span>
            <span class="metric-value">${activeApps.length}<small>人</small></span>
            <span class="metric-foot"><span class="up">+${newThisWeek}</span> 位新候选人本周加入</span>
          </span>
        </button>
        <button class="metric-card" type="button" data-jump="#/interviews">
          <span class="metric-icon coral">${icon('calendar', 17)}</span>
          <span class="metric-copy">
            <span class="metric-label">本周面试 <span class="faint">${weekInterviews.length} 场</span></span>
            <span class="metric-value">${weekInterviews.length}<small>场</small></span>
            <span class="metric-foot">${pendingFeedback.length ? `<span class="warn">${pendingFeedback.length} 份反馈待填写</span>` : '面试反馈都已处理'}</span>
          </span>
        </button>
        <button class="metric-card" type="button" data-jump="#/offers">
          <span class="metric-icon blue">${icon('file-check', 17)}</span>
          <span class="metric-copy">
            <span class="metric-label">Offer 待跟进 <span class="faint">进行中</span></span>
            <span class="metric-value">${openOffers.length}<small>份</small></span>
            <span class="metric-foot">${waitingOffers.length ? `<span class="warn">${waitingOffers.length} 份等待候选人确认</span>` : '暂无待到期的 Offer'}</span>
          </span>
        </button>
      </section>

      <div class="dash-grid">
        <section class="panel dash-span-7">
          <div class="panel-head">
            <div>
              <h2>今日安排</h2>
              <p>${todayInterviews.length ? `${todayInterviews.length} 场面试 · ${thisWeekTasks} 项今日待办` : '今天没有面试安排'}</p>
            </div>
            <button class="text-link-with-arrow" type="button" data-jump="#/interviews">全部面试 ${icon('arrow-right', 12)}</button>
          </div>
          <div class="panel-body">
            ${
              todayInterviews.length
                ? `<div class="schedule-list">${todayInterviews
                    .map((interview) => scheduleInterview(interview))
                    .join('')}</div>`
                : inlineEmpty('今天没有面试安排', '空出来的时间，可以整理反馈或联系人才库里的候选人。')
            }
            ${
              todayTasks.length
                ? `<div class="schedule-day-tasks">
                    <div class="schedule-day-tasks-label"><span>今天还要完成</span><span>${todayTasks.length} 项</span></div>
                    ${todayTasks
                      .slice(0, 4)
                      .map(
                        (task) => `<div class="schedule-task">
                          <button class="task-check" type="button" data-toggle-task="${esc(task.id)}" aria-label="完成待办">${icon('check', 10)}</button>
                          <div class="task-copy"><p>${esc(task.title)}</p><div class="task-sub"><span>${esc(task.time || '今天')}</span><span class="task-priority ${task.priority === '高' ? 'high' : task.priority === '中' ? 'mid' : ''}">${esc(task.priority)}</span></div></div>
                        </div>`
                      )
                      .join('')}
                  </div>`
                : ''
            }
            <div class="schedule-tip">${icon('sparkles', 11)} 面试之间留出 15 分钟，给记录和状态切换一点空间。</div>
          </div>
        </section>

        <aside class="panel dash-span-5">
          <div class="panel-head">
            <div>
              <h2>待办清单</h2>
              <p>${todayTasks.length} 项今天到期 · 共 ${getOpenTasks().length} 项未完成</p>
            </div>
            <button class="icon-btn" type="button" title="新增待办" data-add-task>${icon('plus', 16)}</button>
          </div>
          <div class="panel-body">
            ${
              taskRows.length
                ? `<div class="mini-tasks">${taskRows.map((task) => miniTask(task)).join('')}</div>`
                : inlineEmpty('待办都清空了', '享受一会儿清空的感觉。')
            }
          </div>
          <div class="panel-foot">
            <span>${getOpenTasks().filter((task) => daysUntil(`${task.dueDate}T23:59:59`) < 0).length ? `${getOpenTasks().filter((task) => daysUntil(`${task.dueDate}T23:59:59`) < 0).length} 项已逾期` : '没有逾期事项'}</span>
            <button class="text-link" type="button" data-jump="#/tasks">管理全部待办</button>
          </div>
        </aside>

        <section class="panel dash-span-7">
          <div class="panel-head">
            <div>
              <h2>招聘漏斗</h2>
              <p>当前进行中流程的阶段推进情况</p>
            </div>
            <button class="text-link-with-arrow" type="button" data-jump="#/reports">查看完整报表 ${icon('arrow-right', 12)}</button>
          </div>
          <div class="panel-body">
            ${funnelBase ? `<div class="funnel-list">${funnelRows}</div>
              <div class="funnel-foot"><span>进入流程 ${funnelBase} 人 · 已入职 ${counts[7] || 0} 人</span><span>Offer 转化率 ${overallRate}%</span></div>` : inlineEmpty('还没有候选人进入流程', '先添加职位，再把候选人加入招聘流程。', `<button class="btn btn-sm btn-secondary" type="button" data-jump="#/pipeline">打开流程看板</button>`)}
          </div>
        </section>

        <aside class="panel dash-span-5">
          <div class="panel-head">
            <div>
              <h2>需要关注</h2>
              <p>${attention.length ? `${attention.length} 件事值得今天处理` : '今天没有异常事项'}</p>
            </div>
            <span class="badge ${attention.some((item) => item.severity === 'high') ? 'badge-coral' : 'badge-gray'}">${attention.filter((item) => item.severity === 'high').length} 紧急</span>
          </div>
          <div class="panel-body">
            ${
              attention.length
                ? `<div class="attention-list">${attention
                    .map(
                      (item) => `<button class="attention-item" type="button" data-attention="${esc(item.route)}">
                        <span class="attention-mark ${item.severity === 'high' ? 'high' : ''}">${icon(item.type === 'offer' ? 'file-text' : item.type === 'feedback' ? 'message' : item.type === 'onboarding' ? 'door' : 'clock', 12)}</span>
                        <span class="attention-copy">
                          <span class="attention-title">${esc(item.title)}</span>
                          <span class="attention-meta">${esc(item.meta)}</span>
                        </span>
                        ${icon('chevron-right', 13)}
                      </button>`
                    )
                    .join('')}</div>`
                : inlineEmpty('一切都在轨道上', '没有逾期反馈、到期 Offer 或停滞流程。')
            }
          </div>
        </aside>

        <section class="panel dash-span-8">
          <div class="panel-head">
            <div>
              <h2>在招职位</h2>
              <p>先看高优先级，再安排今天的沟通节奏</p>
            </div>
            <button class="text-link-with-arrow" type="button" data-jump="#/jobs">所有职位 ${icon('arrow-right', 12)}</button>
          </div>
          <div class="panel-body">
            ${
              upcomingJobs.length
                ? `<div class="job-mini-list">${upcomingJobs.map((job) => jobMini(job)).join('')}</div>`
                : inlineEmpty('还没有在招职位', '新建一个职位，开始你的招聘计划。', `<button class="btn btn-sm btn-secondary" type="button" data-hero-job>${icon('plus', 13)} 新建职位</button>`)
            }
          </div>
        </section>

        <aside class="panel dash-span-4">
          <div class="panel-head">
            <div>
              <h2>候选人来源</h2>
              <p>活跃流程与已入职候选人</p>
            </div>
          </div>
          <div class="panel-body">
            ${
              sourceTotal
                ? `<div class="source-layout">
                    <div class="donut" style="background:${donutBackground}">
                      <div class="donut-center"><strong>${sourceTotal}</strong><span>位候选人</span></div>
                    </div>
                    <div class="legend-list">${sourceEntries
                      .slice(0, 5)
                      .map(
                        ([name, count], index) =>
                          `<div class="legend-item"><i class="legend-dot" style="background:${palette[index]}"></i><span class="legend-name">${esc(name)}</span><span class="legend-value">${count}</span></div>`
                      )
                      .join('')}</div>
                  </div>
                  <div class="source-note">${icon('info', 12)} 内推与主动寻访通常有更高的转化率，值得持续投入。</div>`
                : inlineEmpty('暂无来源数据', '加入候选人后，这里会自动统计渠道分布。')
            }
          </div>
        </aside>
      </div>
    </div>
  `;

  function mount(root) {
    root.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => go(btn.dataset.jump));
    });
    root.querySelectorAll('[data-attention]').forEach((btn) => {
      btn.addEventListener('click', () => go(btn.dataset.attention));
    });
    root.querySelectorAll('[data-hero-focus]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (focus.label === '开始使用') {
          openJobForm();
        } else if (focus.label === '今日焦点' && !openTasks.length) {
          import('../actions.js').then(({ openTaskForm }) => openTaskForm());
        } else {
          go(focus.route);
        }
      });
    });
    root.querySelectorAll('[data-hero-interview]').forEach((btn) => {
      btn.addEventListener('click', () => openInterviewForm());
    });
    root.querySelectorAll('[data-hero-job]').forEach((btn) => {
      btn.addEventListener('click', () => openJobForm());
    });
    root.querySelectorAll('[data-add-task]').forEach((btn) => {
      btn.addEventListener('click', () => import('../actions.js').then(({ openTaskForm }) => openTaskForm()));
    });
    root.querySelector('[data-first-job]')?.addEventListener('click', () => openJobForm());
    root.querySelector('[data-first-candidate]')?.addEventListener('click', () => openCandidateForm());
    root.querySelectorAll('[data-toggle-task]').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleTask(btn.dataset.toggleTask);
        document.dispatchEvent(new CustomEvent('shicai:refresh'));
      });
    });
    root.querySelectorAll('[data-open-interview]').forEach((btn) => {
      btn.addEventListener('click', () => go(`#/interviews?id=${btn.dataset.openInterview}`));
    });
    root.querySelectorAll('[data-open-candidate]').forEach((btn) => {
      btn.addEventListener('click', () => go(`#/candidates?id=${btn.dataset.openCandidate}`));
    });
    root.querySelectorAll('[data-go-job]').forEach((row) => {
      row.addEventListener('click', () => go(`#/jobs?id=${row.dataset.goJob}`));
    });
  }

  return { html, mount };
}

function scheduleInterview(interview) {
  const app = applicationById(interview.applicationId);
  const candidate = candidateById(app?.candidateId);
  const job = jobById(app?.jobId);
  const past = isPast(interview.scheduledAt);
  const needsFeedback = past && !interview.feedback;
  return `<div class="schedule-item ${needsFeedback ? 'is-now' : ''} ${interview.feedback ? 'is-done' : ''}">
    <div class="schedule-time"><strong>${esc(formatTime(interview.scheduledAt))}</strong><span>${esc(
      `${interview.duration || 45} 分钟`
    )}</span></div>
    <div class="schedule-rail"></div>
    <div class="schedule-main">
      <div class="schedule-title-line">
        <strong>${esc(candidate?.name || '候选人')} · ${esc(interview.round)}</strong>
        ${badge(needsFeedback ? '待反馈' : interview.status, needsFeedback ? 'coral' : null, true)}
      </div>
      <div class="schedule-note">
        <span>${esc(job?.title || '')}</span>
        <span class="dot-sep">${esc(interview.interviewer)}</span>
        <span class="dot-sep">${esc(interview.type)}</span>
      </div>
    </div>
    <div class="schedule-actions">
      ${
        needsFeedback
          ? `<button class="btn btn-xs btn-coral" type="button" data-open-interview="${esc(interview.id)}">填写反馈</button>`
          : `<button class="btn btn-xs btn-ghost" type="button" data-open-interview="${esc(interview.id)}">详情</button>`
      }
      <button class="icon-btn" type="button" title="查看候选人" data-open-candidate="${esc(candidate?.id || '')}">${icon(
        'chevron-right',
        15
      )}</button>
    </div>
  </div>`;
}

function miniTask(task) {
  const overdue = daysUntil(`${task.dueDate}T23:59:59`) < 0;
  const isToday = task.dueDate === formatDateInput();
  return `<div class="mini-task ${task.done ? 'is-done' : ''}">
    <button class="task-check" type="button" data-toggle-task="${esc(task.id)}" aria-label="完成待办">${icon('check', 11)}</button>
    <div class="task-copy">
      <p>${esc(task.title)}</p>
      <div class="task-sub">
        <span class="task-priority ${task.priority === '高' ? 'high' : task.priority === '中' ? 'mid' : ''}">${esc(
          task.priority || '中'
        )}</span>
        <span class="${overdue ? 'overdue' : ''}">${overdue ? '已逾期' : isToday ? `今天${task.time ? ` ${esc(task.time)}` : ''}` : esc(formatDate(task.dueDate))}</span>
      </div>
    </div>
  </div>`;
}

function jobMini(job) {
  const active = getJobDraftCandidatesCount(job.id);
  const hired = getJobHiredCount(job.id);
  const progress = job.headcount ? Math.min(100, Math.round((hired / job.headcount) * 100)) : 0;
  return `<div class="job-mini" data-go-job="${esc(job.id)}">
    <div>
      <div class="job-mini-title"><span class="priority-dot priority-${job.priority === '高' ? 'high' : job.priority === '低' ? 'low' : 'mid'}"></span>${esc(job.title)}</div>
      <div class="job-mini-sub">${esc(job.department)} · ${esc(job.location)}${job.targetDate ? ` · 目标 ${esc(formatDate(job.targetDate))}` : ''}</div>
    </div>
    <div class="job-mini-progress">
      ${progressBar(hired, job.headcount || 1, 'green')}
      <span>${hired}/${job.headcount} 入职</span>
    </div>
    <div class="job-mini-count"><strong>${active}</strong> 人在流程</div>
    <span style="color:var(--faint)">${icon('chevron-right', 13)}</span>
  </div>`;
}

function shortName(name = '') {
  if (!name) return '你';
  if (name.length <= 3) return name;
  return name.slice(-2);
}
