import { icon } from '../icons.js';
import {
  openModal,
  toast,
  badge,
  avatar,
  emptyState,
  inlineEmpty,
  formField,
  stars,
  scorePill,
  confirmDialog,
} from '../ui.js';
import {
  getState,
  applicationById,
  candidateById,
  jobById,
  interviewById,
  setInterviewStatus,
  submitInterviewFeedback,
  getInterviewsNeedingFeedback,
} from '../store.js';
import {
  esc,
  formatDate,
  formatDateFull,
  formatTime,
  formatDateTime,
  weekdayCN,
  dayLabel,
  sameDay,
  isPast,
  scoreOfFeedback,
  downloadText,
  stampForFile,
  relativeTime,
  formatDateInput,
  daysUntil,
} from '../utils.js';
import { FEEDBACK_DIMENSIONS, RECOMMENDATIONS, INTERVIEW_TYPES } from '../data.js';
import { openInterviewForm, go } from '../actions.js';

let activeScope = 'upcoming';
let selectedDate = null;

function scopeCounts(interviews) {
  const notCancelled = interviews.filter((item) => item.status !== '已取消');
  return {
    upcoming: notCancelled.filter(
      (item) => new Date(item.scheduledAt) >= new Date() && !item.feedback
    ).length,
    pending: notCancelled.filter(
      (item) => new Date(item.scheduledAt) < new Date() && !item.feedback
    ).length,
    completed: interviews.filter((item) => item.feedback || item.status === '已完成').length,
    all: interviews.length,
  };
}

export function render({ params }) {
  const state = getState();
  const queryId = params.get('id');
  const all = [...state.interviews];
  const counts = scopeCounts(all);
  const now = new Date();
  const weekStart = new Date(now);
  weekStart.setDate(weekStart.getDate() - (weekStart.getDay() || 7) + 1);
  weekStart.setHours(0, 0, 0, 0);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(weekStart);
    d.setDate(d.getDate() + i);
    return d;
  });
  const weekInterviews = all.filter((item) => {
    const d = new Date(item.scheduledAt);
    return d >= weekStart && d < new Date(weekStart.getTime() + 7 * 86400000) && item.status !== '已取消';
  });

  let filtered = all.filter((interview) => {
    const date = new Date(interview.scheduledAt);
    if (activeScope === 'upcoming') return date >= now && !interview.feedback && interview.status !== '已取消';
    if (activeScope === 'pending')
      return date < now && !interview.feedback && interview.status !== '已取消';
    if (activeScope === 'completed') return interview.feedback || interview.status === '已完成';
    return true;
  });
  if (selectedDate) filtered = filtered.filter((item) => sameDay(item.scheduledAt, selectedDate));
  const upcomingForICS = all.filter(
    (item) => item.status !== '已取消' && new Date(item.scheduledAt) >= new Date() && !item.feedback
  );
  const grouped = groupInterviews(filtered, activeScope);

  const html = `
    <div class="view interviews-view">
      <header class="page-head">
        <div class="page-head-copy">
          <div class="eyebrow">INTERVIEWS</div>
          <h1>面试安排</h1>
          <p class="subtitle">让每一场面试都有准备、有反馈、有下一步。本周共 ${weekInterviews.length} 场面试。</p>
        </div>
        <div class="page-head-actions">
          <button class="btn btn-secondary" type="button" data-export-ics>${icon('download', 14)} 导出日历</button>
          <button class="btn btn-primary" type="button" data-schedule-interview>${icon('calendar-plus', 15)} 安排面试</button>
        </div>
      </header>

      <div class="summary-strip">
        <div class="summary-cell"><span>本周面试</span><strong>${weekInterviews.length}<small> 场</small></strong></div>
        <div class="summary-cell"><span>待确认</span><strong>${all.filter((item) => item.status === '待确认' && new Date(item.scheduledAt) >= now).length}<small> 场</small></strong></div>
        <div class="summary-cell"><span>待填写反馈</span><strong>${getInterviewsNeedingFeedback().length}<small> 份</small></strong></div>
        <div class="summary-cell"><span>已完成</span><strong>${all.filter((item) => item.feedback).length}<small> 场</small></strong></div>
      </div>

      <div class="week-strip">
        ${weekDays
          .map((day) => {
            const items = all.filter(
              (item) => sameDay(item.scheduledAt, day) && item.status !== '已取消'
            );
            const isToday = sameDay(day, now);
            const active = selectedDate && sameDay(day, selectedDate);
            return `<button class="week-day ${isToday ? 'is-today' : ''} ${active ? 'is-active' : ''} ${
              items.length ? 'has-events' : ''
            }" type="button" data-week-date="${formatDateInput(day)}">
              <span class="week-day-name">${esc(weekdayCN(day))}</span>
              <span class="week-day-num">${day.getDate()}</span>
              <span class="week-day-count">${items.length ? `${items.length} 场` : '—'}</span>
            </button>`;
          })
          .join('')}
      </div>

      <div class="interview-toolbar">
        <div class="tabs interview-tabs">
          ${[
            ['upcoming', '即将开始', counts.upcoming],
            ['pending', '待反馈', counts.pending],
            ['completed', '已完成', counts.completed],
            ['all', '全部', counts.all],
          ]
            .map(
              ([value, label, count]) =>
                `<button class="tab ${activeScope === value ? 'is-active' : ''}" type="button" data-scope="${value}">${label}<span class="tab-count">${count}</span></button>`
            )
            .join('')}
        </div>
        <div class="spacer"></div>
        ${selectedDate ? `<button class="filter-chip is-active" type="button" data-clear-date>${icon('calendar', 12)} ${esc(formatDate(selectedDate))} ${icon('x', 11)}</button>` : ''}
        <span class="interview-tip">${icon('info', 12)} 面试时间为本地时间</span>
      </div>

      <div class="interview-groups" id="interview-groups">
        ${
          filtered.length
            ? grouped
                .map(
                  (group) => `<section class="interview-group">
                    <div class="interview-group-label">${esc(group.label)}<span>${group.items.length} 场</span></div>
                    ${group.items.map((interview) => interviewRow(interview)).join('')}
                  </section>`
                )
                .join('')
            : emptyState(
                'calendar',
                activeScope === 'pending' ? '没有待填写的面试反馈' : selectedDate ? '这一天没有面试安排' : '这个列表还是空的',
                activeScope === 'pending' ? '反馈及时归档，才能让下一步决策更清晰。' : '可以安排一场新的面试，或切换到其他视图。',
                `<button class="btn btn-sm btn-secondary" type="button" data-schedule-interview>${icon('calendar-plus', 13)} 安排面试</button>`
              )
        }
      </div>
    </div>
  `;

  function mount(root) {
    root.querySelectorAll('[data-schedule-interview]').forEach((btn) =>
      btn.addEventListener('click', () => openInterviewForm())
    );
    root.querySelectorAll('[data-export-ics]').forEach((btn) =>
      btn.addEventListener('click', () => exportICS(upcomingForICS))
    );
    root.querySelectorAll('[data-scope]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeScope = btn.dataset.scope;
        document.dispatchEvent(new CustomEvent('shicai:refresh'));
      });
    });
    root.querySelectorAll('[data-week-date]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectedDate = selectedDate && sameDay(selectedDate, btn.dataset.weekDate) ? null : btn.dataset.weekDate;
        if (selectedDate) activeScope = 'all';
        document.dispatchEvent(new CustomEvent('shicai:refresh'));
      });
    });
    root.querySelector('[data-clear-date]')?.addEventListener('click', () => {
      selectedDate = null;
      document.dispatchEvent(new CustomEvent('shicai:refresh'));
    });
    root.querySelectorAll('[data-open-interview]').forEach((row) => {
      row.addEventListener('click', (event) => {
        if (event.target.closest('button, a')) return;
        openInterviewDetail(row.dataset.openInterview);
      });
    });
    root.querySelectorAll('[data-feedback-interview]').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        openFeedbackForm(btn.dataset.feedbackInterview);
      });
    });
    root.querySelectorAll('[data-confirm-interview]').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        setInterviewStatus(btn.dataset.confirmInterview, '已确认');
        toast('面试已确认');
        document.dispatchEvent(new CustomEvent('shicai:refresh'));
      });
    });
    root.querySelectorAll('[data-adjust-interview]').forEach((btn) => {
      btn.addEventListener('click', (event) => {
        event.stopPropagation();
        const interview = interviewById(btn.dataset.adjustInterview);
        if (interview) openInterviewForm({ interview });
      });
    });

    if (queryId) {
      const interview = interviewById(queryId);
      if (interview) {
        const modal = openInterviewDetail(queryId);
        if (modal) {
          modal.onClose = () => {
            if (location.hash.includes('?id=')) history.replaceState(null, '', '#/interviews');
          };
        }
      }
    }
  }

  return { html, mount };
}

function groupInterviews(interviews, scope) {
  const groups = new Map();
  const sorted = [...interviews].sort((a, b) => {
    const delta = new Date(a.scheduledAt) - new Date(b.scheduledAt);
    return scope === 'completed' ? -delta : delta;
  });
  for (const interview of sorted) {
    const key = formatDateInput(interview.scheduledAt);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(interview);
  }
  return [...groups.entries()].map(([date, items]) => {
    const diff = daysUntil(`${date}T23:59:59`);
    const label =
      Math.abs(diff) <= 2
        ? `${dayLabel(date)} · ${formatDate(date)} ${weekdayCN(date)}`
        : `${formatDate(date)} ${weekdayCN(date)}`;
    return { label, items };
  });
}

function interviewRow(interview) {
  const app = applicationById(interview.applicationId);
  const candidate = candidateById(app?.candidateId);
  const job = jobById(app?.jobId);
  const past = isPast(interview.scheduledAt);
  const needsFeedback = past && !interview.feedback && interview.status !== '已取消';
  const typeIcon = interview.type === '电话沟通' ? 'phone' : interview.type === '视频面试' ? 'video' : 'map-pin';
  return `<article class="interview-row ${past ? 'is-past' : ''}" data-open-interview="${esc(interview.id)}" role="button" tabindex="0">
    <div class="interview-time-block">
      <strong>${esc(formatTime(interview.scheduledAt))}</strong>
      <span>${esc(`${interview.duration || 45} 分钟`)}</span>
    </div>
    <div class="interview-main">
      <div class="interview-title">
        ${avatar(candidate?.name, candidate?.avatarColor, 'sm')}
        <strong>${esc(candidate?.name || '候选人')}</strong>
        <span class="muted-job">${esc(job?.title || '')} · ${esc(interview.round)}</span>
        ${badge(needsFeedback ? '待反馈' : interview.status, needsFeedback ? 'coral' : null, true)}
      </div>
      <div class="interview-meta">
        <span>${icon(typeIcon, 11)} ${esc(interview.type)}</span>
        <span>${icon('user', 11)} ${esc(interview.interviewer)}</span>
        <span>${icon(interview.type === '视频面试' ? 'video' : 'map-pin', 11)} ${esc(interview.location || '—')}</span>
        ${app?.stage ? `<span>流程 · ${esc(app.stage === 'final' ? '终面' : interview.round)}</span>` : ''}
      </div>
    </div>
    <div class="interview-actions">
      ${
        needsFeedback
          ? `<button class="btn btn-xs btn-coral" type="button" data-feedback-interview="${esc(interview.id)}">填写反馈</button>`
          : interview.feedback
          ? `<span class="interview-feedback-score">${scorePill(scoreOfFeedback(interview.feedback))}</span>`
          : interview.status === '待确认'
          ? `<button class="btn btn-xs btn-secondary" type="button" data-confirm-interview="${esc(interview.id)}">确认安排</button>`
          : ''
      }
      ${
        !past && !interview.feedback
          ? `<button class="icon-btn" type="button" title="调整时间" data-adjust-interview="${esc(interview.id)}">${icon('clock', 14)}</button>`
          : ''
      }
      <button class="icon-btn" type="button" title="查看详情" data-open-interview="${esc(interview.id)}">${icon(
        'chevron-right',
        15
      )}</button>
    </div>
  </article>`;
}

function interviewTypeIcon(type) {
  return type === '电话沟通' ? 'phone' : type === '视频面试' ? 'video' : 'map-pin';
}

export function openInterviewDetail(interviewId) {
  const interview = interviewById(interviewId);
  if (!interview) return null;
  const app = applicationById(interview.applicationId);
  const candidate = candidateById(app?.candidateId);
  const job = jobById(app?.jobId);
  const past = isPast(interview.scheduledAt);
  const needsFeedback = past && !interview.feedback && interview.status !== '已取消';
  const modal = openModal({
    title: `${interview.round} · ${candidate?.name || '候选人'}`,
    subtitle: `${job?.title || ''} · ${formatDateTime(interview.scheduledAt)}`,
    eyebrow: 'INTERVIEW DETAIL',
    size: 'lg',
    content: `
      <div class="interview-detail-head">
        <div class="interview-detail-person">
          ${avatar(candidate?.name, candidate?.avatarColor, 'lg')}
          <div>
            <strong>${esc(candidate?.name || '候选人')}</strong>
            <span>${esc(candidate?.currentTitle || '')}${candidate?.currentCompany ? ` @ ${esc(candidate.currentCompany)}` : ''}</span>
          </div>
        </div>
        <div class="interview-detail-status">${badge(needsFeedback ? '待反馈' : interview.status, needsFeedback ? 'coral' : null, true)}</div>
      </div>
      ${needsFeedback ? `<div class="inline-warning" style="margin-bottom:14px">${icon('alert', 15)} 面试已结束，还没有填写反馈。及时反馈能帮助候选人更快进入下一步。</div>` : ''}
      <div class="detail-two-col" style="margin-bottom:14px">
        <div class="detail-block">
          <h4>时间</h4>
          <p style="font-size:15px;font-weight:600">${esc(formatDateFull(interview.scheduledAt))}<br>${esc(formatTime(interview.scheduledAt))} - ${esc(
            addMinutesLabel(interview.scheduledAt, interview.duration)
          )}</p>
          <p class="muted small">${esc(`${interview.duration || 45} 分钟 · ${weekdayCN(interview.scheduledAt)}`)}</p>
        </div>
        <div class="detail-block">
          <h4>形式与地点</h4>
          <p style="display:flex;align-items:center;gap:5px">${icon(interviewTypeIcon(interview.type), 14)} ${esc(interview.type)}</p>
          <p class="muted small">${esc(interview.location || '未填写地点')}</p>
          ${interview.meetingUrl ? `<a class="text-link" href="${esc(interview.meetingUrl)}" target="_blank" rel="noopener" style="display:inline-flex;gap:4px;margin-top:5px">${icon('video', 12)} 打开会议链接</a>` : ''}
        </div>
      </div>
      <div class="mini-detail-row"><span>面试官</span><span>${esc(interview.interviewer)}</span></div>
      <div class="mini-detail-row"><span>候选人流程</span><span>${esc(job?.title || '—')} · ${esc(app?.stage || '—')}</span></div>
      <div class="mini-detail-row"><span>安排时间</span><span>${esc(relativeTime(interview.createdAt))}</span></div>
      ${interview.notes ? `<div class="detail-block" style="margin-top:12px"><h4>面试备注</h4><p>${esc(interview.notes)}</p></div>` : ''}
      ${
        interview.feedback
          ? `<div style="margin-top:16px">
              <div class="profile-section-title">面试反馈</div>
              ${feedbackSummary(interview.feedback)}
            </div>`
          : ''
      }
    `,
    footer: `
      <button class="btn btn-ghost" type="button" data-close-detail>关闭</button>
      <button class="btn btn-secondary" type="button" data-reschedule>调整时间</button>
      ${
        interview.status === '待确认'
          ? `<button class="btn btn-secondary" type="button" data-confirm>确认安排</button>`
          : ''
      }
      ${
        needsFeedback
          ? `<button class="btn btn-primary" type="button" data-feedback>填写面试反馈</button>`
          : !interview.feedback && interview.status !== '已取消'
          ? `<button class="btn btn-primary" type="button" data-feedback>提前填写反馈</button>`
          : ''
      }
      ${
        interview.status !== '已取消' && !interview.feedback
          ? `<button class="btn btn-ghost" type="button" data-cancel-interview>取消面试</button>`
          : ''
      }
    `,
    onMount(modalEl, layer) {
      const close = () => layer.close();
      modalEl.querySelector('[data-close-detail]').addEventListener('click', close);
      modalEl.querySelector('[data-reschedule]').addEventListener('click', () => {
        close();
        setTimeout(() => openInterviewForm({ interview }), 190);
      });
      modalEl.querySelector('[data-confirm]')?.addEventListener('click', () => {
        setInterviewStatus(interview.id, '已确认');
        toast('面试已确认');
        close();
        setTimeout(() => document.dispatchEvent(new CustomEvent('shicai:refresh')), 30);
      });
      modalEl.querySelector('[data-feedback]')?.addEventListener('click', () => {
        close();
        setTimeout(() => openFeedbackForm(interview.id), 190);
      });
      modalEl.querySelector('[data-cancel-interview]')?.addEventListener('click', async () => {
        const yes = await confirmDialog({
          title: '取消这场面试？',
          message: '面试会标记为已取消，候选人资料和流程不会受到影响。',
          confirmLabel: '取消面试',
          danger: true,
        });
        if (!yes) return;
        setInterviewStatus(interview.id, '已取消');
        toast('面试已取消');
        close();
        setTimeout(() => document.dispatchEvent(new CustomEvent('shicai:refresh')), 30);
      });
    },
  });
  return modal;
}

function addMinutesLabel(iso, minutes) {
  const date = new Date(new Date(iso).getTime() + (Number(minutes) || 45) * 60000);
  return formatTime(date);
}

function feedbackSummary(feedback) {
  return `<div class="feedback-summary">
    <div class="feedback-summary-head">
      ${stars(scoreOfFeedback(feedback), 13)}
      <strong>${esc(feedback.recommendation || '已完成')}</strong>
      <span class="muted small" style="margin-left:auto">综合 ${scoreOfFeedback(feedback) || '—'} 分</span>
    </div>
    <div class="feedback-ratings">
      ${FEEDBACK_DIMENSIONS.map(
        (dim) => `<div class="feedback-rating-line"><span>${esc(dim.label)}</span><strong>${
          feedback.ratings?.[dim.key] || '—'
        } / 5</strong></div>`
      ).join('')}
    </div>
    <div class="feedback-text">
      ${feedback.strengths ? `<p><b>优势：</b>${esc(feedback.strengths)}</p>` : ''}
      ${feedback.concerns ? `<p><b>顾虑：</b>${esc(feedback.concerns)}</p>` : ''}
      ${feedback.notes ? `<p><b>补充：</b>${esc(feedback.notes)}</p>` : ''}
    </div>
  </div>`;
}

export function openFeedbackForm(interviewId) {
  const interview = interviewById(interviewId);
  if (!interview) return;
  const app = applicationById(interview.applicationId);
  const candidate = candidateById(app?.candidateId);
  const job = jobById(app?.jobId);
  const initialRatings = { ...Object.fromEntries(FEEDBACK_DIMENSIONS.map((dim) => [dim.key, 4])), ...(interview.feedback?.ratings || {}) };
  const ratings = { ...initialRatings };
  let recommendation = interview.feedback?.recommendation || '推荐';
  const average = () =>
    Number(
      (
        Object.values(ratings).reduce((acc, value) => acc + Number(value), 0) / FEEDBACK_DIMENSIONS.length
      ).toFixed(1)
    );
  openModal({
    title: '记录面试反馈',
    subtitle: `${candidate?.name || '候选人'} · ${job?.title || ''} · ${interview.round}`,
    eyebrow: 'INTERVIEW FEEDBACK',
    size: 'lg',
    content: `
      <form id="feedback-form" class="form-stack">
        <div class="feedback-total">
          <div>
            <span>综合评分</span>
            <strong id="feedback-average">${average().toFixed(1)}</strong>
            <small>/ 5.0</small>
          </div>
          <div class="feedback-total-stars" id="feedback-average-stars">${stars(average(), 17)}</div>
        </div>
        <div class="rating-grid">
          ${FEEDBACK_DIMENSIONS.map(
            (dim) => `<div class="rating-row" data-rating-row="${dim.key}">
              <span class="rating-label">${esc(dim.label)}</span>
              <div class="rating-stars">
                ${[1, 2, 3, 4, 5]
                  .map(
                    (value) =>
                      `<button class="rating-star ${value <= ratings[dim.key] ? 'is-on' : ''}" type="button" data-dim="${dim.key}" data-rating="${value}" title="${value} 分">${icon(
                        'star-filled',
                        18
                      )}</button>`
                  )
                  .join('')}
              </div>
              <span class="rating-value">${ratings[dim.key]}.0</span>
            </div>`
          ).join('')}
        </div>
        <div class="form-section">
          <div class="form-section-title">整体判断</div>
          <div class="radio-pills" id="recommendation-pills">
            ${RECOMMENDATIONS.map(
              (value) =>
                `<label class="radio-pill"><input type="radio" name="recommendation" value="${esc(value)}" ${
                  recommendation === value ? 'checked' : ''
                } /><span>${esc(value)}</span></label>`
            ).join('')}
          </div>
        </div>
        <div class="form-grid">
          ${formField({
            label: '突出优势',
            name: 'strengths',
            type: 'textarea',
            value: interview.feedback?.strengths || '',
            rows: 3,
            span: 2,
            placeholder: '哪些表现让你印象比较深？',
          })}
          ${formField({
            label: '顾虑 / 待验证',
            name: 'concerns',
            type: 'textarea',
            value: interview.feedback?.concerns || '',
            rows: 3,
            span: 2,
            placeholder: '还有哪些不确定？建议下一轮重点确认什么？',
          })}
          ${formField({
            label: '补充备注',
            name: 'notes',
            type: 'textarea',
            value: interview.feedback?.notes || '',
            rows: 2,
            span: 2,
            placeholder: '给团队的其他信息。',
          })}
        </div>
      </form>
    `,
    footer: `
      <button class="btn btn-ghost" type="button" data-cancel>取消</button>
      <button class="btn btn-primary" type="submit" form="feedback-form">保存反馈</button>
    `,
    onMount(modalEl, layer) {
      modalEl.querySelector('[data-cancel]').addEventListener('click', () => layer.close());
      const updateDisplay = () => {
        modalEl.querySelector('#feedback-average').textContent = average().toFixed(1);
        modalEl.querySelector('#feedback-average-stars').innerHTML = stars(average(), 17);
        FEEDBACK_DIMENSIONS.forEach((dim) => {
          const row = modalEl.querySelector(`[data-rating-row="${dim.key}"]`);
          row.querySelectorAll('.rating-star').forEach((star) => {
            star.classList.toggle('is-on', Number(star.dataset.rating) <= ratings[dim.key]);
          });
          row.querySelector('.rating-value').textContent = `${Number(ratings[dim.key]).toFixed(0)}.0`;
        });
      };
      modalEl.querySelectorAll('.rating-star').forEach((star) => {
        star.addEventListener('click', () => {
          ratings[star.dataset.dim] = Number(star.dataset.rating);
          updateDisplay();
        });
      });
      modalEl.querySelectorAll('input[name="recommendation"]').forEach((input) => {
        input.addEventListener('change', () => {
          recommendation = input.value;
        });
      });
      modalEl.querySelector('#feedback-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const formData = new FormData(event.target);
        if (!Object.values(ratings).every((value) => value >= 1)) {
          toast('请完成所有维度的评分', { type: 'error' });
          return;
        }
        const submit = modalEl.querySelector('[type="submit"]');
        submit.disabled = true;
        submit.textContent = '保存中…';
        submitInterviewFeedback(interview.id, {
          ratings,
          recommendation,
          strengths: String(formData.get('strengths') || '').trim(),
          concerns: String(formData.get('concerns') || '').trim(),
          notes: String(formData.get('notes') || '').trim(),
        });
        layer.close();
        toast('面试反馈已保存');
        setTimeout(() => document.dispatchEvent(new CustomEvent('shicai:refresh')), 30);
      });
    },
  });
}

function exportICS(interviews) {
  if (!interviews.length) {
    toast('没有可以导出的面试安排', { type: 'info' });
    return;
  }
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//ShiCai Talent Desk//CN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];
  for (const interview of interviews) {
    const app = applicationById(interview.applicationId);
    const candidate = candidateById(app?.candidateId);
    const job = jobById(app?.jobId);
    const start = new Date(interview.scheduledAt);
    const end = new Date(start.getTime() + (Number(interview.duration) || 45) * 60000);
    const formatICS = (date) =>
      `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(
        date.getUTCDate()
      ).padStart(2, '0')}T${String(date.getUTCHours()).padStart(2, '0')}${String(date.getUTCMinutes()).padStart(
        2,
        '0'
      )}00Z`;
    lines.push(
      'BEGIN:VEVENT',
      `UID:${interview.id}@shicai.local`,
      `DTSTAMP:${formatICS(new Date())}`,
      `DTSTART:${formatICS(start)}`,
      `DTEND:${formatICS(end)}`,
      `SUMMARY:${escapeICS(`面试：${candidate?.name || '候选人'} - ${job?.title || ''}（${interview.round}）`)}`,
      `DESCRIPTION:${escapeICS(`面试官：${interview.interviewer}\n形式：${interview.type}\n${interview.notes || ''}`)}`,
      `LOCATION:${escapeICS(interview.location || '')}`,
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  downloadText(`拾才-面试日程-${stampForFile()}.ics`, lines.join('\r\n'), 'text/calendar;charset=utf-8');
  toast(`已导出 ${interviews.length} 场面试到日历`);
}

function escapeICS(text) {
  return String(text || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}
