import { icon } from '../icons.js';
import {
  openDrawer,
  openModal,
  toast,
  avatar,
  badge,
  emptyState,
  inlineEmpty,
  formField,
  confirmDialog,
} from '../ui.js';
import {
  getState,
  applicationById,
  candidateById,
  jobById,
  offerById,
  setOfferStatus,
  getOnboardingForApplication,
} from '../store.js';
import {
  esc,
  formatDate,
  formatDateTime,
  relativeTime,
  daysUntil,
  fmtCurrency,
  pct,
} from '../utils.js';
import { OFFER_STATUSES } from '../data.js';
import { openOfferForm, go } from '../actions.js';
import { openCandidateDetail } from './candidate-detail.js';

let activeStatus = '全部';

export function render({ params }) {
  const state = getState();
  const queryId = params.get('id');
  const offers = [...state.offers].sort((a, b) => {
    const statusOrder = { 已发出: 0, 审批中: 1, 草稿: 2, 已接受: 3, 已入职: 4, 已拒绝: 5 };
    if (statusOrder[a.status] !== statusOrder[b.status]) return statusOrder[a.status] - statusOrder[b.status];
    return new Date(b.updatedAt) - new Date(a.updatedAt);
  });
  const counts = {
    全部: offers.length,
    草稿: offers.filter((offer) => offer.status === '草稿').length,
    审批中: offers.filter((offer) => offer.status === '审批中').length,
    已发出: offers.filter((offer) => offer.status === '已发出').length,
    已接受: offers.filter((offer) => offer.status === '已接受').length,
    已入职: offers.filter((offer) => offer.status === '已入职').length,
    已拒绝: offers.filter((offer) => offer.status === '已拒绝').length,
  };
  const activeOffers = offers.filter((offer) => !['已拒绝', '已入职'].includes(offer.status));
  const decided = offers.filter((offer) => ['已接受', '已入职', '已拒绝'].includes(offer.status));
  const accepted = offers.filter((offer) => ['已接受', '已入职'].includes(offer.status));
  const acceptance = decided.length ? pct(accepted.length, decided.length) : 0;
  const waiting = offers.filter((offer) => offer.status === '已发出');

  const filtered = activeStatus === '全部' ? offers : offers.filter((offer) => offer.status === activeStatus);

  const html = `
    <div class="view offers-view">
      <header class="page-head">
        <div class="page-head-copy">
          <div class="eyebrow">OFFERS</div>
          <h1>Offer 管理</h1>
          <p class="subtitle">从薪酬沟通到入职确认，把每一个承诺都记录清楚。</p>
        </div>
        <div class="page-head-actions">
          <button class="btn btn-secondary" type="button" data-add-offer>${icon('plus', 14)} 新建 Offer</button>
        </div>
      </header>

      <div class="offer-summary-grid">
        <div class="offer-summary-card"><span>${icon('file-text', 12)} 进行中 Offer</span><strong>${activeOffers.length}</strong><small>份需要关注</small></div>
        <div class="offer-summary-card"><span>${icon('clock', 12)} 等待候选人确认</span><strong>${waiting.length}</strong><small>${waiting.length ? '建议在今天跟进一次' : '暂无待回复'}</small></div>
        <div class="offer-summary-card"><span>${icon('check', 12)} 已接受 / 已入职</span><strong>${accepted.length}</strong><small>位候选人</small></div>
        <div class="offer-summary-card"><span>${icon('trending', 12)} 接受率</span><strong>${decided.length ? `${acceptance}%` : '—'}</strong><small>${decided.length ? `基于 ${decided.length} 份有结果的 Offer` : '尚无结果数据'}</small></div>
      </div>

      <div class="table-toolbar">
        <div class="segmented">
          ${['全部', '审批中', '已发出', '已接受', '已入职']
            .map(
              (status) =>
                `<button class="segment ${activeStatus === status ? 'is-active' : ''}" type="button" data-offer-status="${status}">${status}<span>${counts[status]}</span></button>`
            )
            .join('')}
        </div>
        <div class="spacer"></div>
        <div class="search-box">
          ${icon('search', 14)}
          <input type="search" id="offer-search" placeholder="搜索候选人、职位…" autocomplete="off" />
        </div>
      </div>

      ${
        offers.length
          ? `<div class="table-wrap">
              <table class="data-table offer-table">
                <thead><tr><th>候选人</th><th>职位</th><th>薪酬方案</th><th>预计入职</th><th>有效期</th><th>状态</th><th>最近更新</th><th></th></tr></thead>
                <tbody id="offer-table-body">
                  ${offers.map((offer) => offerRow(offer)).join('')}
                </tbody>
              </table>
            </div>
            <div id="offer-no-results" ${filtered.length ? 'hidden' : ''}>${emptyState('search', '没有符合条件的 Offer', '调整筛选条件，或新建一份 Offer 方案。')}</div>`
          : emptyState(
              'file-check',
              '还没有 Offer',
              '当候选人进入终面或 Offer 阶段后，可以在这里创建薪酬方案，并跟踪候选人的确认进度。',
              `<button class="btn btn-primary" type="button" data-add-offer>${icon('plus', 15)} 新建 Offer</button>`
            )
      }
      <div class="table-foot">
        <span>显示 <strong id="offer-visible-count">${filtered.length}</strong> 份 Offer</span>
        <span>Offer 数据只保存在本机</span>
      </div>
    </div>
  `;

  function mount(root) {
    root.querySelectorAll('[data-add-offer]').forEach((btn) =>
      btn.addEventListener('click', () => openOfferForm())
    );
    const applyFilter = () => {
      let visible = 0;
      const q = (root.querySelector('#offer-search')?.value || '').trim().toLowerCase();
      root.querySelectorAll('[data-offer-row]').forEach((row) => {
        const statusMatch = activeStatus === '全部' || row.dataset.status === activeStatus;
        const searchMatch = !q || (row.dataset.search || '').includes(q);
        const show = statusMatch && searchMatch;
        row.hidden = !show;
        if (show) visible += 1;
      });
      const count = root.querySelector('#offer-visible-count');
      if (count) count.textContent = visible;
      const no = root.querySelector('#offer-no-results');
      if (no) no.hidden = visible > 0;
      const wrap = root.querySelector('.table-wrap');
      if (wrap) wrap.hidden = visible === 0;
    };
    root.querySelectorAll('[data-offer-status]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeStatus = btn.dataset.offerStatus;
        root.querySelectorAll('[data-offer-status]').forEach((b) => b.classList.toggle('is-active', b === btn));
        applyFilter();
      });
    });
    root.querySelector('#offer-search')?.addEventListener('input', applyFilter);
    root.querySelectorAll('[data-open-offer]').forEach((row) => {
      row.addEventListener('click', (event) => {
        if (event.target.closest('button, a')) return;
        go(`#/offers?id=${row.dataset.openOffer}`);
      });
    });
    applyFilter();

    if (queryId) {
      const drawer = openOfferDetail(queryId);
      if (drawer) {
        drawer.onClose = () => {
          if (location.hash.includes('?id=')) history.replaceState(null, '', '#/offers');
        };
      }
    }
  }

  return { html, mount };
}

function offerRow(offer) {
  const app = applicationById(offer.applicationId);
  const candidate = candidateById(app?.candidateId);
  const job = jobById(app?.jobId);
  const total = (offer.baseSalary || 0) * (offer.months || 0) + (offer.bonus || 0);
  const expireDays = offer.expiresAt ? daysUntil(`${offer.expiresAt}T23:59:59`) : null;
  return `<tr class="row-click" data-offer-row data-open-offer="${esc(offer.id)}" data-status="${esc(
    offer.status
  )}" data-search="${esc(`${candidate?.name || ''} ${job?.title || ''} ${offer.status}`.toLowerCase())}">
    <td>
      <div class="person-cell">
        ${avatar(candidate?.name, candidate?.avatarColor, 'md')}
        <div class="person-cell-copy">
          <div class="person-name">${esc(candidate?.name || '未知候选人')}</div>
          <div class="person-meta">${esc(candidate?.currentTitle || '')}</div>
        </div>
      </div>
    </td>
    <td><div class="job-cell">${esc(job?.title || '—')}<span>${esc(job?.department || '')}</span></div></td>
    <td><div class="offer-comp">${fmtCurrency(offer.baseSalary)} × ${offer.months}<span> · 年现金 ${fmtCurrency(total)}</span></div></td>
    <td><span class="nowrap">${esc(formatDate(offer.startDate))}</span></td>
    <td>
      <span class="nowrap ${offer.status === '已发出' && expireDays !== null && expireDays <= 4 ? 'coral strong' : ''}">${esc(
        formatDate(offer.expiresAt)
      )}</span>
      ${offer.status === '已发出' && expireDays !== null ? `<div class="person-meta ${expireDays <= 4 ? 'coral' : ''}">${expireDays < 0 ? `已过期 ${Math.abs(expireDays)} 天` : `${expireDays} 天后到期`}</div>` : ''}
    </td>
    <td>${badge(offer.status, null, true)}</td>
    <td><span class="muted small">${esc(relativeTime(offer.updatedAt))}</span></td>
    <td><span class="row-arrow">${icon('chevron-right', 14)}</span></td>
  </tr>`;
}

export function openOfferDetail(offerId) {
  const offer = offerById(offerId);
  if (!offer) return null;
  const app = applicationById(offer.applicationId);
  const candidate = candidateById(app?.candidateId);
  const job = jobById(app?.jobId);
  const onboarding = app ? getOnboardingForApplication(app.id) : null;
  const total = (offer.baseSalary || 0) * (offer.months || 0) + (offer.bonus || 0);
  const stages = ['草稿', '审批中', '已发出', '已接受', '已入职'];
  const currentStage = stages.indexOf(offer.status);
  const expireDays = offer.expiresAt ? daysUntil(`${offer.expiresAt}T23:59:59`) : null;
  const actions = [];

  if (offer.status === '草稿') {
    actions.push({ label: '提交审批', tone: 'btn-primary', status: '审批中', confirm: '提交后会进入审批中状态。' });
  }
  if (offer.status === '审批中') {
    actions.push({ label: '审批通过并发出', tone: 'btn-primary', status: '已发出' });
    actions.push({ label: '退回草稿', tone: 'btn-secondary', status: '草稿' });
  }
  if (offer.status === '已发出') {
    actions.push({ label: '标记已接受', tone: 'btn-primary', status: '已接受' });
    actions.push({
      label: '标记已拒绝',
      tone: 'btn-secondary',
      status: '已拒绝',
      confirm: '确认候选人已拒绝这份 Offer？之后建议记录拒绝原因，并保持长期联系。',
    });
  }
  if (offer.status === '已接受') {
    actions.push({ label: '确认已入职', tone: 'btn-primary', status: '已入职', confirm: '确认后会把候选人标记为已入职，并完成入职清单。' });
  }
  if (offer.status === '已拒绝') {
    actions.push({ label: '重新发起', tone: 'btn-secondary', status: '草稿' });
  }

  const drawer = openDrawer({
    title: 'Offer 详情',
    subtitle: `${candidate?.name || '候选人'} · ${job?.title || ''}`,
    eyebrow: 'OFFER DETAIL',
    size: 'lg',
    headExtra: `<button class="icon-btn" type="button" title="编辑 Offer" data-edit-offer>${icon('edit', 17)}</button>`,
    content: `
      <div class="offer-detail-hero">
        <div class="eyebrow">TOTAL CASH / YEAR</div>
        <h3>${esc(candidate?.name || '候选人')} · ${esc(job?.title || '')}</h3>
        <p>${esc(job?.department || '')} · 预计 ${esc(formatDate(offer.startDate))} 入职</p>
        <div class="offer-total">${fmtCurrency(total)} <small>年现金收入</small></div>
        <div class="hero-tag">${badge(offer.status, null, true)}</div>
      </div>

      ${
        offer.status === '已拒绝'
          ? `<div class="inline-warning" style="margin-bottom:14px">${icon('alert', 15)} 这份 Offer 已被拒绝。建议记录原因，并保持与候选人的长期联系。</div>`
          : `<div class="offer-stage-bar">${stages
              .map(
                (stage, index) =>
                  `<div class="offer-stage-step ${index < currentStage ? 'done' : ''} ${index === currentStage ? 'current' : ''}">${esc(stage)}</div>`
              )
              .join('')}</div>`
      }

      ${
        offer.status === '已发出' && expireDays !== null && expireDays <= 4
          ? `<div class="inline-warning" style="margin-bottom:14px">${icon('clock', 15)} ${
              expireDays < 0 ? `这份 Offer 已过期 ${Math.abs(expireDays)} 天` : `这份 Offer 将在 ${expireDays} 天后到期`
            }，建议尽快确认候选人意向。</div>`
          : ''
      }

      <div class="profile-section">
        <div class="profile-section-title">薪酬方案</div>
        <div class="comp-grid">
          <div class="comp-item"><span>月薪</span><strong>${fmtCurrency(offer.baseSalary)}</strong></div>
          <div class="comp-item"><span>年薪结构</span><strong>${offer.months}<small> 个月</small></strong></div>
          <div class="comp-item"><span>签字费 / 奖金</span><strong>${offer.bonus ? fmtCurrency(offer.bonus) : '—'}</strong></div>
          <div class="comp-item"><span>股权 / 其他</span><strong style="font-size:12px">${esc(offer.equity || '—')}</strong></div>
        </div>
        <div class="mini-detail-row" style="margin-top:7px"><span>年现金合计</span><span>${fmtCurrency(total)}</span></div>
      </div>

      <div class="profile-section">
        <div class="profile-section-title">时间与审批</div>
        <div class="mini-detail-row"><span>预计入职日期</span><span>${esc(formatDate(offer.startDate))}</span></div>
        <div class="mini-detail-row"><span>Offer 有效期至</span><span class="${expireDays !== null && expireDays <= 4 && offer.status === '已发出' ? 'coral' : ''}">${esc(formatDate(offer.expiresAt))}</span></div>
        <div class="mini-detail-row"><span>审批人</span><span>${esc(offer.approver || '—')}</span></div>
        <div class="mini-detail-row"><span>创建 / 审批时间</span><span>${esc(formatDateTime(offer.createdAt))}${offer.approvedAt ? ` · ${esc(formatDateTime(offer.approvedAt))}` : ''}</span></div>
        <div class="mini-detail-row"><span>最近更新</span><span>${esc(relativeTime(offer.updatedAt))}</span></div>
      </div>

      ${offer.notes ? `<div class="detail-block" style="margin-bottom:16px"><h4>Offer 备注</h4><p>${esc(offer.notes)}</p></div>` : ''}

      ${
        onboarding
          ? `<div class="inline-note" style="display:flex;align-items:center;gap:8px;margin-bottom:16px">${icon('door', 15)} 已创建入职准备，开始日期 ${esc(formatDate(onboarding.startDate))} · 完成 ${onboarding.items.filter((i) => i.done).length}/${onboarding.items.length}
              <button class="text-link" type="button" data-go-onboarding style="margin-left:auto">查看入职准备</button></div>`
          : ''
      }

      <div class="offer-actions">
        <button class="btn btn-sm btn-secondary" type="button" data-view-candidate>${icon('user', 13)} 候选人档案</button>
        ${
          onboarding
            ? `<button class="btn btn-sm btn-ghost" type="button" data-go-onboarding>${icon('door', 13)} 入职跟进</button>`
            : ''
        }
        <div class="spacer"></div>
        ${actions
          .map(
            (action) =>
              `<button class="btn btn-sm ${action.tone}" type="button" data-offer-action="${esc(
                action.status
              )}" data-confirm="${esc(action.confirm || '')}">${esc(action.label)}</button>`
          )
          .join('')}
      </div>
    `,
    onMount(panel, layer) {
      const close = () => {
        if (location.hash.includes('?id=')) history.replaceState(null, '', '#/offers');
        layer.close();
      };
      layer.onClose = () => {
        if (location.hash.includes('?id=')) history.replaceState(null, '', '#/offers');
      };
      panel.querySelector('[data-edit-offer]')?.addEventListener('click', () => openOfferForm({ offer }));
      panel.querySelector('[data-view-candidate]')?.addEventListener('click', () => {
        close();
        setTimeout(() => openCandidateDetail(candidate?.id), 180);
      });
      panel.querySelectorAll('[data-go-onboarding]').forEach((btn) => {
        btn.addEventListener('click', () => {
          close();
          setTimeout(() => go('#/onboarding'), 180);
        });
      });
      panel.querySelectorAll('[data-offer-action]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const next = btn.dataset.offerAction;
          const message = btn.dataset.confirm;
          if (message) {
            const yes = await confirmDialog({
              title: `将 Offer 标记为「${next}」？`,
              message,
              confirmLabel: '确认',
              danger: next === '已拒绝',
            });
            if (!yes) return;
          }
          const result = setOfferStatus(offer.id, next);
          if (!result.ok) {
            toast('状态更新失败', { type: 'error' });
            return;
          }
          const note =
            next === '已接受'
              ? 'Offer 已接受，入职准备已自动创建'
              : next === '已入职'
              ? '已确认入职，候选人流程已完成'
              : `Offer 已更新为「${next}」`;
          toast(note);
          close();
          setTimeout(() => document.dispatchEvent(new CustomEvent('shicai:refresh')), 30);
        });
      });
    },
  });
  return drawer;
}
