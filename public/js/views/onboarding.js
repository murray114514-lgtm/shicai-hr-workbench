import { icon } from '../icons.js';
import {
  openDrawer,
  openModal,
  toast,
  avatar,
  badge,
  emptyState,
  formField,
  confirmDialog,
} from '../ui.js';
import {
  getState,
  applicationById,
  candidateById,
  jobById,
  onboardingById,
  createOnboarding,
  updateOnboarding,
  toggleOnboardingItem,
  completeOnboarding,
  getOnboardingForApplication,
} from '../store.js';
import {
  esc,
  formatDate,
  formatDateFull,
  daysUntil,
  relativeTime,
  pct,
} from '../utils.js';
import { DEFAULT_ONBOARDING_ITEMS } from '../data.js';
import { go } from '../actions.js';
import { openCandidateDetail } from './candidate-detail.js';

let activeTab = '待入职';

export function render({ params }) {
  const state = getState();
  const queryId = params.get('id');
  const records = [...state.onboardings].sort(
    (a, b) => new Date(a.startDate) - new Date(b.startDate)
  );
  const counts = {
    待入职: records.filter((item) => item.status === '待入职').length,
    入职中: records.filter((item) => item.status === '入职中').length,
    已完成: records.filter((item) => item.status === '已完成').length,
    全部: records.length,
  };
  const filtered = activeTab === '全部' ? records : records.filter((item) => item.status === activeTab);
  const within7 = records.filter((item) => {
    if (item.status === '已完成') return false;
    const days = daysUntil(`${item.startDate}T00:00:00`);
    return days >= 0 && days <= 7;
  }).length;
  const activeRecords = records.filter((item) => item.status !== '已完成');
  const totalItems = activeRecords.reduce((acc, item) => acc + item.items.length, 0);
  const doneItems = activeRecords.reduce((acc, item) => acc + item.items.filter((i) => i.done).length, 0);
  const completion = totalItems ? pct(doneItems, totalItems) : 0;

  const html = `
    <div class="view onboarding-view">
      <header class="page-head">
        <div class="page-head-copy">
          <div class="eyebrow">ONBOARDING</div>
          <h1>入职跟进</h1>
          <p class="subtitle">Offer 不是终点。把入职前的每一步都照顾好，让新人第一天就能感到被欢迎。</p>
        </div>
        <div class="page-head-actions">
          <button class="btn btn-secondary" type="button" data-new-onboarding>${icon('user-plus', 14)} 创建入职跟进</button>
        </div>
      </header>

      <div class="summary-strip">
        <div class="summary-cell"><span>待入职</span><strong>${counts.待入职}<small> 人</small></strong></div>
        <div class="summary-cell"><span>7 天内入职</span><strong>${within7}<small> 人</small></strong></div>
        <div class="summary-cell"><span>入职准备完成度</span><strong>${completion}<small>%</small></strong></div>
        <div class="summary-cell"><span>已完成入职</span><strong>${counts.已完成}<small> 人</small></strong></div>
      </div>

      <div class="table-toolbar">
        <div class="segmented">
          ${['待入职', '入职中', '已完成', '全部']
            .map(
              (status) =>
                `<button class="segment ${status === activeTab ? 'is-active' : ''}" type="button" data-onboard-tab="${status}">${status}<span>${counts[status]}</span></button>`
            )
            .join('')}
        </div>
        <div class="spacer"></div>
        <span class="muted small">按入职日期排序</span>
      </div>

      ${
        records.length
          ? filtered.length
            ? `<div class="onboarding-grid">${filtered.map((record) => onboardCard(record)).join('')}</div>`
            : emptyState(
                'door',
                activeTab === '已完成' ? '还没有完成入职的记录' : `没有${activeTab}的候选人`,
                '当 Offer 被接受后，可以在这里持续跟进入职准备。',
                `<button class="btn btn-secondary btn-sm" type="button" data-new-onboarding>${icon('plus', 13)} 创建入职跟进</button>`
              )
          : emptyState(
              'door',
              '入职跟进还是空的',
              '当候选人接受 Offer 后，会自动创建入职准备清单；你也可以手动为即将入职的候选人创建。',
              `<button class="btn btn-primary" type="button" data-new-onboarding>${icon('plus', 15)} 创建入职跟进</button>`
            )
      }
    </div>
  `;

  function mount(root) {
    root.querySelectorAll('[data-new-onboarding]').forEach((btn) =>
      btn.addEventListener('click', () => openOnboardingForm())
    );
    root.querySelectorAll('[data-onboard-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.onboardTab;
        document.dispatchEvent(new CustomEvent('shicai:refresh'));
      });
    });
    root.querySelectorAll('[data-open-onboarding]').forEach((card) => {
      card.addEventListener('click', () => go(`#/onboarding?id=${card.dataset.openOnboarding}`));
      card.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          go(`#/onboarding?id=${card.dataset.openOnboarding}`);
        }
      });
    });
    if (queryId) {
      const record = onboardingById(queryId);
      if (record) {
        const drawer = openOnboardingDetail(queryId);
        if (drawer) {
          drawer.onClose = () => {
            if (location.hash.includes('?id=')) history.replaceState(null, '', '#/onboarding');
          };
        }
      }
    }
  }

  return { html, mount };
}

function onboardCard(record) {
  const app = applicationById(record.applicationId);
  const candidate = candidateById(app?.candidateId);
  const job = jobById(app?.jobId);
  const days = daysUntil(`${record.startDate}T00:00:00`);
  const done = record.items.filter((item) => item.done).length;
  const percent = record.items.length ? Math.round((done / record.items.length) * 100) : 0;
  const countdown =
    record.status === '已完成'
      ? '已入职'
      : days > 0
      ? `${days}`
      : days === 0
      ? '今天'
      : `已入职 ${Math.abs(days)} 天`;
  return `<article class="onboard-card" tabindex="0" role="button" data-open-onboarding="${esc(record.id)}">
    <div class="onboard-head">
      ${avatar(candidate?.name, candidate?.avatarColor, 'lg')}
      <div class="onboard-identity">
        <div class="onboard-name">${esc(candidate?.name || '未知候选人')}</div>
        <div class="onboard-role">${esc(job?.title || '—')} · ${esc(record.department || job?.department || '')}</div>
      </div>
      ${badge(record.status, null, true)}
    </div>
    <div class="onboard-countdown">${esc(countdown)}${record.status !== '已完成' && days > 0 ? '<small>天后入职</small>' : record.status !== '已完成' && days === 0 ? '<small>入职</small>' : ''}</div>
    <div class="onboard-date">${esc(formatDateFull(record.startDate))} · 创建于 ${esc(relativeTime(record.createdAt))}</div>
    <div class="onboard-progress">
      <div class="onboard-progress-label"><span>入职准备</span><strong>${done} / ${record.items.length}</strong></div>
      <div class="progress ${percent === 100 ? 'progress-gold' : ''}"><span style="width:${percent}%"></span></div>
    </div>
    <div class="onboard-foot">
      <span>${icon('user', 11)} 导师 ${esc(record.buddy || '待安排')}</span>
      <span>${percent}% 完成</span>
    </div>
  </article>`;
}

export function openOnboardingDetail(recordId) {
  const record = onboardingById(recordId);
  if (!record) return null;
  const app = applicationById(record.applicationId);
  const candidate = candidateById(app?.candidateId);
  const job = jobById(app?.jobId);
  const done = record.items.filter((item) => item.done).length;
  const percent = record.items.length ? Math.round((done / record.items.length) * 100) : 0;
  const days = daysUntil(`${record.startDate}T00:00:00`);
  let changed = false;

  const drawer = openDrawer({
    title: `${candidate?.name || '候选人'} · 入职准备`,
    subtitle: `${job?.title || ''} · ${record.department || job?.department || ''}`,
    eyebrow: 'ONBOARDING',
    size: 'lg',
    headExtra: `<button class="icon-btn" type="button" title="编辑入职信息" data-edit-onboarding>${icon('edit', 17)}</button>`,
    content: `
      <div class="onboard-overview">
        <div class="ring-progress" style="--value:${percent}"><strong>${percent}%</strong></div>
        <div class="onboard-overview-copy">
          <strong>${esc(
            record.status === '已完成'
              ? '已完成入职'
              : days > 0
              ? `${days} 天后入职`
              : days === 0
              ? '今天入职'
              : `已入职 ${Math.abs(days)} 天`
          )}</strong>
          <span>${esc(formatDateFull(record.startDate))} · 导师 ${esc(record.buddy || '待安排')}</span>
          <div style="display:flex;gap:6px;margin-top:8px">${badge(record.status, null, true)} ${avatar(candidate?.name, candidate?.avatarColor, 'sm')}</div>
        </div>
        <button class="btn btn-sm btn-secondary" type="button" data-view-candidate style="margin-left:auto">候选人档案</button>
      </div>

      <div class="profile-section">
        <div class="profile-section-title">入职清单 <span data-checklist-progress>${done} / ${record.items.length} 已完成</span></div>
        <div class="checklist">
          ${record.items
            .map(
              (item) => `<div class="check-row ${item.done ? 'is-done' : ''}" data-check-row="${esc(item.id)}">
                <button class="task-check ${item.done ? 'is-done' : ''}" type="button" data-toggle-item="${esc(item.id)}" aria-label="切换完成状态">${icon('check', 11)}</button>
                <div class="check-copy">
                  <strong>${esc(item.label)}</strong>
                  <span>${item.dueDate ? `截止 ${esc(formatDate(item.dueDate))}` : '无截止日期'}${item.done ? ' · 已完成' : ''}</span>
                </div>
              </div>`
            )
            .join('')}
        </div>
      </div>

      <div class="profile-section">
        <div class="profile-section-title">入职安排</div>
        <div class="mini-detail-row"><span>预计入职日期</span><span>${esc(formatDateFull(record.startDate))}</span></div>
        <div class="mini-detail-row"><span>所属部门</span><span>${esc(record.department || job?.department || '—')}</span></div>
        <div class="mini-detail-row"><span>入职导师</span><span>${esc(record.buddy || '待安排')}</span></div>
        <div class="mini-detail-row"><span>创建时间</span><span>${esc(relativeTime(record.createdAt))}</span></div>
      </div>

      ${record.notes ? `<div class="detail-block" style="margin-bottom:16px"><h4>入职备注</h4><p>${esc(record.notes)}</p></div>` : ''}

      <div class="offer-actions">
        <button class="btn btn-sm btn-secondary" type="button" data-edit-onboarding>${icon('edit', 13)} 编辑信息</button>
        <button class="btn btn-sm btn-ghost" type="button" data-view-offer>${icon('file-text', 13)} 查看 Offer</button>
        <div class="spacer"></div>
        ${
          record.status !== '已完成'
            ? `<button class="btn btn-sm btn-primary" type="button" data-complete-onboarding>${icon('check', 13)} 确认已入职</button>`
            : `<span class="badge badge-green">${icon('check', 11)} 已完成入职</span>`
        }
      </div>
    `,
    onMount(panel, layer) {
      const close = () => {
        if (location.hash.includes('?id=')) history.replaceState(null, '', '#/onboarding');
        layer.close();
      };
      layer.onClose = () => {
        if (changed) setTimeout(() => document.dispatchEvent(new CustomEvent('shicai:refresh')), 50);
        if (location.hash.includes('?id=')) history.replaceState(null, '', '#/onboarding');
      };
      panel.querySelector('[data-edit-onboarding]')?.addEventListener('click', () => {
        openOnboardingForm(record);
      });
      panel.querySelector('[data-view-candidate]')?.addEventListener('click', () => {
        close();
        setTimeout(() => openCandidateDetail(candidate?.id), 180);
      });
      panel.querySelector('[data-view-offer]')?.addEventListener('click', () => {
        close();
        setTimeout(() => go('#/offers'), 180);
      });
      panel.querySelectorAll('[data-toggle-item]').forEach((btn) => {
        btn.addEventListener('click', () => {
          toggleOnboardingItem(record.id, btn.dataset.toggleItem);
          changed = true;
          const row = panel.querySelector(`[data-check-row="${btn.dataset.toggleItem}"]`);
          const isDone = row.classList.toggle('is-done');
          btn.classList.toggle('is-done', isDone);
          const updated = onboardingById(record.id);
          const nowDone = updated.items.filter((item) => item.done).length;
          const nowPercent = Math.round((nowDone / updated.items.length) * 100);
          panel.querySelector('.ring-progress').style.setProperty('--value', nowPercent);
          panel.querySelector('.ring-progress strong').textContent = `${nowPercent}%`;
          panel.querySelector('[data-checklist-progress]').textContent = `${nowDone} / ${updated.items.length} 已完成`;
          if (nowDone === updated.items.length) {
            toast('入职清单已全部完成，可以确认入职了');
          }
        });
      });
      panel.querySelector('[data-complete-onboarding]')?.addEventListener('click', async () => {
        const yes = await confirmDialog({
          title: '确认已完成入职？',
          message: '确认后候选人会标记为已入职，Offer 状态同步为已入职，所有入职清单项将标记完成。',
          confirmLabel: '确认入职',
        });
        if (!yes) return;
        completeOnboarding(record.id);
        toast('已完成入职，进入试用期跟进');
        close();
        setTimeout(() => document.dispatchEvent(new CustomEvent('shicai:refresh')), 30);
      });
    },
  });
  return drawer;
}

export function openOnboardingForm(record = null) {
  const isEdit = Boolean(record);
  const state = getState();
  const applications = state.applications
    .filter((app) => app.status === 'active' && !getOnboardingForApplication(app.id))
    .map((app) => ({ app, candidate: candidateById(app.candidateId), job: jobById(app.jobId) }))
    .filter((item) => item.candidate && item.job);
  if (!isEdit && !applications.length) {
    toast('没有可创建入职跟进的候选人，请先确认 Offer 已被接受', { type: 'info' });
    return;
  }
  const firstApp = applications[0]?.app;
  const initialDept = firstApp ? jobById(firstApp.jobId)?.department || '' : '';
  const defaultDate = new Date();
  defaultDate.setDate(defaultDate.getDate() + 7);
  const defaultDateString = `${defaultDate.getFullYear()}-${String(defaultDate.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(defaultDate.getDate()).padStart(2, '0')}`;
  openModal({
    title: isEdit ? '编辑入职安排' : '创建入职跟进',
    subtitle: isEdit ? '调整入职信息不会影响候选人已经完成的审批。' : '为即将入职的同事建立一份清晰的准备清单。',
    eyebrow: 'ONBOARDING',
    size: 'lg',
    content: `
      <form id="onboarding-form" class="form-stack">
        ${
          isEdit
            ? `<div class="info-banner">${icon('info', 14)} 正在编辑 ${esc(candidateById(applicationById(record.applicationId)?.candidateId)?.name || '候选人')} 的入职安排。</div>`
            : `<div class="form-grid">
                ${formField({
                  label: '候选人 / 职位',
                  name: 'applicationId',
                  type: 'select',
                  required: true,
                  options: applications.map(({ app, candidate, job }) => ({
                    value: app.id,
                    label: `${candidate.name} · ${job.title}`,
                  })),
                  span: 2,
                })}
              </div>`
        }
        <div class="form-grid">
          ${formField({
            label: '预计入职日期',
            name: 'startDate',
            type: 'date',
            value: record?.startDate || defaultDateString,
            required: true,
          })}
          ${formField({
            label: '所属部门',
            name: 'department',
            value: record?.department || initialDept,
            placeholder: '例如：产品研发部',
          })}
          ${formField({
            label: '入职导师 / Buddy',
            name: 'buddy',
            value: record?.buddy || '',
            placeholder: '负责帮助新人融入的同事',
          })}
          ${formField({
            label: '入职备注',
            name: 'notes',
            type: 'textarea',
            value: record?.notes || '',
            rows: 4,
            placeholder: '比如设备偏好、入职当天安排、需要提前告知的事项…',
            span: 2,
          })}
        </div>
        ${
          !isEdit
            ? `<div class="inline-note">${icon('info', 13)} 会自动生成 ${DEFAULT_ONBOARDING_ITEMS.length} 项标准入职清单，并根据入职日期倒推截止时间。</div>`
            : ''
        }
      </form>
    `,
    footer: `<button class="btn btn-ghost" type="button" data-cancel>取消</button><button class="btn btn-primary" type="submit" form="onboarding-form">${isEdit ? '保存安排' : '创建跟进'}</button>`,
    onMount(modal, layer) {
      modal.querySelector('[data-cancel]').addEventListener('click', () => layer.close());
      modal.querySelector('#onboarding-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const raw = Object.fromEntries(new FormData(event.target).entries());
        if (!raw.startDate) {
          toast('请选择入职日期', { type: 'error' });
          return;
        }
        if (isEdit) {
          updateOnboarding(record.id, {
            startDate: raw.startDate,
            department: raw.department.trim(),
            buddy: raw.buddy.trim(),
            notes: raw.notes.trim(),
          });
          toast('入职安排已更新');
        } else {
          const result = createOnboarding({
            applicationId: raw.applicationId,
            startDate: raw.startDate,
            department: raw.department.trim(),
            buddy: raw.buddy.trim(),
            notes: raw.notes.trim(),
          });
          if (!result.ok) {
            toast(result.error || '创建失败', { type: 'error' });
            return;
          }
          toast('入职跟进已创建');
        }
        layer.close();
        setTimeout(() => document.dispatchEvent(new CustomEvent('shicai:refresh')), 30);
      });
    },
  });
}
