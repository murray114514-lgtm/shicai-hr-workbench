import { icon } from '../icons.js';
import {
  openDrawer,
  openModal,
  closeAllOverlays,
  toast,
  avatar,
  badge,
  stageBadge,
  priorityBadge,
  scorePill,
  stars,
  emptyState,
  inlineEmpty,
  timeline,
  fileTile,
  formField,
  confirmDialog,
} from '../ui.js';
import {
  getState,
  candidateById,
  jobById,
  applicationById,
  getApplicationsForCandidate,
  getInterviewsForApplication,
  getOffersForApplication,
  getOnboardingForApplication,
  toggleCandidateStar,
  addCandidateNote,
  moveApplication,
  restoreApplication,
  rejectApplication,
  uploadResume,
  deleteResume,
} from '../store.js';
import {
  esc,
  formatDateTime,
  formatDate,
  relativeTime,
  stageLabel,
  stageMeta,
  stageIndex,
  scoreOfFeedback,
  fmtCurrency,
  formatFileSize,
  copyText,
  isPast,
  truncate,
} from '../utils.js';
import { PIPELINE, FEEDBACK_DIMENSIONS } from '../data.js';
import {
  openCandidateForm,
  openInterviewForm,
  openOfferForm,
  openAddToJob,
  openRejectForm,
  go,
} from '../actions.js';

function candidateApps(candidateId) {
  return getApplicationsForCandidate(candidateId).sort((a, b) => {
    const order = { active: 0, hired: 1, rejected: 2, withdrawn: 3 };
    if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
    return new Date(b.updatedAt) - new Date(a.updatedAt);
  });
}

function stageStepper(app) {
  const currentIndex = stageIndex(app.stage);
  return `<div class="stage-stepper">${PIPELINE.map((stage, index) => {
    const current = index === currentIndex && app.status !== 'hired';
    const done = app.status === 'hired' ? index <= 7 : index < currentIndex;
    return `<div class="stage-step ${done ? 'done' : ''} ${current ? 'current' : ''}" title="${esc(
      stage.hint
    )}">
      <span class="stage-step-dot"></span>
      <span>${esc(stage.short)}</span>
    </div>`;
  }).join('')}</div>`;
}

function appTimeline(app) {
  if (!app.stageHistory?.length) return '';
  const items = [...app.stageHistory].sort((a, b) => new Date(a.at) - new Date(b.at));
  return `<div class="app-timeline">${items
    .slice(-4)
    .reverse()
    .map(
      (item) => `<div class="app-timeline-item"><time>${esc(formatDate(item.at))}</time><span>${esc(
        stageLabel(item.stage)
      )}${item.note ? ` · ${esc(item.note)}` : ''}</span></div>`
    )
    .join('')}</div>`;
}

function interviewFeedbackSummary(interview) {
  if (!interview.feedback) return '';
  const feedback = interview.feedback;
  return `<div class="feedback-summary" style="margin-top:9px">
    <div class="feedback-summary-head">
      ${stars(scoreOfFeedback(feedback), 12)}
      <strong>${esc(feedback.recommendation || '已完成')}</strong>
      <span class="muted small" style="margin-left:auto">${scoreOfFeedback(feedback) || '—'} 分</span>
    </div>
    <div class="feedback-ratings">
      ${FEEDBACK_DIMENSIONS.map(
        (dim) => `<div class="feedback-rating-line"><span>${esc(dim.label)}</span><strong>${
          feedback.ratings?.[dim.key] || '—'
        }</strong></div>`
      ).join('')}
    </div>
    ${feedback.strengths ? `<div class="feedback-text"><p><b>优势：</b>${esc(feedback.strengths)}</p>` : ''}
    ${feedback.concerns ? `<p><b>顾虑：</b>${esc(feedback.concerns)}</p>` : ''}
    ${feedback.notes ? `<p><b>备注：</b>${esc(feedback.notes)}</p>` : ''}
  </div>`;
}

function applicationCard(app) {
  const job = jobById(app.jobId);
  const interviews = getInterviewsForApplication(app.id);
  const offers = getOffersForApplication(app.id);
  const onboarding = getOnboardingForApplication(app.id);
  const isActive = app.status === 'active';
  return `<div class="app-card">
    <div class="app-card-head">
      <div>
        <div class="app-card-title">${esc(job?.title || '职位已删除')}</div>
        <div class="app-card-sub">${esc(job?.department || '')}${job?.location ? ` · ${esc(job.location)}` : ''} · 加入 ${esc(
          relativeTime(app.appliedAt)
        )}</div>
      </div>
      <div class="app-card-actions">
        ${badge(
          app.status === 'active' ? (app.stage === 'offer' ? 'Offer 阶段' : '进行中') : app.status === 'hired' ? '已入职' : '已淘汰',
          app.status === 'rejected' ? 'red' : app.stage === 'hired' ? 'green' : 'blue'
        )}
        ${
          isActive
            ? `<button class="btn btn-xs btn-secondary" type="button" data-arrange="${esc(app.id)}">安排面试</button>
               <button class="btn btn-xs btn-ghost" type="button" data-move-app="${esc(app.id)}">推进</button>`
            : `<button class="btn btn-xs btn-ghost" type="button" data-restore-app="${esc(app.id)}">恢复流程</button>`
        }
      </div>
    </div>
    ${stageStepper(app)}
    <div class="app-card-sub" style="display:flex;gap:9px;flex-wrap:wrap;margin-top:6px">
      <span>${icon('calendar', 11)} ${interviews.length} 场面试</span>
      <span>${icon('file-text', 11)} ${offers.length} 份 Offer</span>
      ${onboarding ? `<span>${icon('door', 11)} 入职准备 ${onboarding.items.filter((i) => i.done).length}/${onboarding.items.length}</span>` : ''}
      ${app.rejectReason ? `<span>原因：${esc(app.rejectReason)}</span>` : ''}
    </div>
    ${appTimeline(app)}
    <div class="app-card-actions" style="margin-top:9px;justify-content:flex-end">
      ${
        ['final', 'offer', 'onboarding'].includes(app.stage) && !offers.length
          ? `<button class="btn btn-xs btn-coral" type="button" data-create-offer="${esc(app.id)}">创建 Offer</button>`
          : ''
      }
      ${isActive ? `<button class="btn btn-xs btn-ghost" type="button" data-reject-app="${esc(app.id)}">结束流程</button>` : ''}
    </div>
  </div>`;
}

function interviewCard(interview) {
  const app = applicationById(interview.applicationId);
  const job = jobById(app?.jobId);
  const feedbackScore = scoreOfFeedback(interview.feedback);
  const timePast = isPast(interview.scheduledAt);
  return `<div class="app-card">
    <div class="app-card-head">
      <div>
        <div class="app-card-title">${esc(interview.round)} · ${esc(job?.title || '')}</div>
        <div class="app-card-sub">${esc(formatDateTime(interview.scheduledAt))} · ${esc(
          interview.type
        )} · ${esc(interview.interviewer)}</div>
      </div>
      <div class="app-card-actions">
        ${badge(interview.status, null, true)}
        ${feedbackScore ? scorePill(feedbackScore) : ''}
      </div>
    </div>
    ${interview.location ? `<div class="app-card-sub" style="margin-top:4px">${icon('map-pin', 11)} ${esc(interview.location)}</div>` : ''}
    ${
      interview.feedback
        ? interviewFeedbackSummary(interview)
        : `<div class="inline-note" style="margin-top:8px">${icon('info', 13)} ${
            timePast ? '面试时间已过，仍需补充反馈。' : '面试尚未开始。'
          }</div>`
    }
    <div class="app-card-actions" style="justify-content:flex-end;margin-top:8px">
      <button class="btn btn-xs btn-secondary" type="button" data-go-interview="${esc(interview.id)}">查看面试详情</button>
    </div>
  </div>`;
}

function offerCard(offer) {
  const app = applicationById(offer.applicationId);
  const job = jobById(app?.jobId);
  const total = (offer.baseSalary || 0) * (offer.months || 0) + (offer.bonus || 0);
  return `<div class="app-card">
    <div class="app-card-head">
      <div>
        <div class="app-card-title">${esc(job?.title || '')} · Offer</div>
        <div class="app-card-sub">${fmtCurrency(offer.baseSalary)} × ${offer.months} 薪${offer.bonus ? ` + ${fmtCurrency(offer.bonus)} 奖金` : ''} · ${esc(formatDate(offer.startDate))} 入职</div>
      </div>
      <div class="app-card-actions">${badge(offer.status, null, true)}</div>
    </div>
    <div class="mini-detail-row"><span>年现金收入</span><span>${fmtCurrency(total)}</span></div>
    <div class="mini-detail-row"><span>有效期</span><span>${esc(formatDate(offer.expiresAt))}</span></div>
    <div class="app-card-actions" style="justify-content:flex-end;margin-top:8px">
      <button class="btn btn-xs btn-secondary" type="button" data-go-offer="${esc(offer.id)}">查看 Offer</button>
    </div>
  </div>`;
}

export function openCandidateDetail(candidateId, options = {}) {
  const candidate = candidateById(candidateId);
  if (!candidate) {
    toast('候选人不存在或已被删除', { type: 'error' });
    return;
  }
  const apps = candidateApps(candidateId);
  const allInterviews = apps.flatMap((app) =>
    getInterviewsForApplication(app.id).map((interview) => ({ ...interview, _app: app }))
  );
  const allOffers = apps.flatMap((app) => getOffersForApplication(app.id));
  const notes = (getState().activities || [])
    .filter((activity) => activity.candidateId === candidateId)
    .sort((a, b) => new Date(b.at) - new Date(a.at));
  const activeApp = apps.find((app) => app.status === 'active');
  const primaryInterviewApp = activeApp || apps[0];
  let activeTab = options.tab || 'overview';

  const overviewHTML = `
    <div class="profile-section">
      <div class="profile-section-title">候选人概述</div>
      ${
        candidate.summary
          ? `<p class="profile-summary">${esc(candidate.summary)}</p>`
          : `<div class="inline-empty"><strong>还没有摘要</strong><span>记录一个让你记住 TA 的理由。</span></div>`
      }
    </div>
    <div class="profile-section">
      <div class="profile-section-title">联系方式</div>
      <div class="contact-grid">
        ${contactItem('phone', '手机', candidate.phone, 'tel')}
        ${contactItem('mail', '邮箱', candidate.email, 'mailto')}
        ${contactItem('building', '当前公司', candidate.currentCompany)}
        ${contactItem('map-pin', '所在城市', candidate.city)}
      </div>
    </div>
    <div class="profile-section">
      <div class="profile-section-title">候选人信息</div>
      <dl class="detail-list">
        <div><dt>当前职位</dt><dd>${esc(candidate.currentTitle || '—')}</dd></div>
        <div><dt>工作年限</dt><dd>${candidate.years ? `${candidate.years} 年` : '—'}</dd></div>
        <div><dt>期望薪资</dt><dd>${esc(candidate.expectedSalary || '—')}</dd></div>
        <div><dt>到岗周期</dt><dd>${esc(candidate.noticePeriod || '—')}</dd></div>
        <div><dt>学历</dt><dd>${esc(candidate.education?.degree || '—')}${candidate.education?.school ? ` · ${esc(candidate.education.school)}` : ''}</dd></div>
        <div><dt>专业 / 毕业</dt><dd>${esc(candidate.education?.major || '—')}${candidate.education?.year ? ` · ${candidate.education.year}` : ''}</dd></div>
        <div><dt>来源渠道</dt><dd>${esc(candidate.source || '—')}</dd></div>
        <div><dt>最近联系</dt><dd>${candidate.lastContactAt ? esc(relativeTime(candidate.lastContactAt)) : '—'}</dd></div>
      </dl>
    </div>
    <div class="profile-section">
      <div class="profile-section-title">技能标签</div>
      <div class="skill-cloud">
        ${
          [...(candidate.skills || []), ...(candidate.tags || [])]
            .filter(Boolean)
            .map((skill, index) => `<span class="skill-chip" style="${index >= (candidate.skills || []).length ? 'background:var(--surface-muted);color:var(--muted)' : ''}">${esc(skill)}</span>`)
            .join('') || '<span class="muted small">还没有添加技能标签</span>'
        }
      </div>
    </div>
    <div class="profile-section">
      <div class="profile-section-title">简历附件 <button class="btn-link" type="button" data-upload-resume>${icon('upload', 12)} 上传简历</button></div>
      <div class="resume-upload" data-dropzone>
        ${icon('cloud-upload', 22)}
        <strong>拖拽简历到这里，或点击选择</strong>
        <span>支持 PDF / Word · 最大 15MB · 文件只保存在本机</span>
        <input type="file" accept=".pdf,.doc,.docx" hidden data-resume-input />
      </div>
      <div data-file-list>
        ${
          candidate.resumeFiles?.length
            ? candidate.resumeFiles
                .map((file) =>
                  fileTile(file, { deletable: true }).replace(
                    'data-delete-file="',
                    'data-delete-file="'
                  )
                )
                .join('')
            : ''
        }
      </div>
    </div>
    ${
      candidate.links?.length
        ? `<div class="profile-section"><div class="profile-section-title">链接</div><div class="tag-list">${candidate.links
            .map(
              (link) =>
                `<a class="tag" href="${esc(link.url)}" target="_blank" rel="noopener">${icon('link', 11)} ${esc(link.label || link.url)}</a>`
            )
            .join('')}</div></div>`
        : ''
    }
  `;

  const pipelineHTML = `
    <div class="profile-section">
      <div class="profile-section-title">招聘流程 <button class="btn-link" type="button" data-add-to-job>${icon('plus', 12)} 加入其他职位</button></div>
      ${apps.length ? apps.map(applicationCard).join('') : emptyState('kanban', '尚未加入招聘流程', '把候选人加入职位后，就能在流程看板中推进。', `<button class="btn btn-sm btn-primary" type="button" data-add-to-job>${icon('plus', 13)} 加入职位</button>`)}
    </div>
  `;

  const interviewsHTML = `
    <div class="profile-section">
      <div class="profile-section-title">面试记录 <button class="btn-link" type="button" data-arrange-first>${icon('plus', 12)} 安排面试</button></div>
      ${allInterviews.length ? allInterviews.sort((a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt)).map(interviewCard).join('') : inlineEmpty('还没有面试记录', '安排一场面试，开始更深入的了解。')}
    </div>
  `;

  const offersHTML = `
    <div class="profile-section">
      <div class="profile-section-title">Offer 记录</div>
      ${allOffers.length ? allOffers.map(offerCard).join('') : inlineEmpty('还没有 Offer', '候选人进入终面后可以创建 Offer 方案。')}
    </div>
  `;

  const notesHTML = `
    <div class="profile-section">
      <div class="profile-section-title">添加一条备注</div>
      <form class="note-box" data-note-form>
        <textarea name="note" placeholder="记录这次沟通的关键信息、候选人的偏好或者你的判断…" required></textarea>
        <div style="display:flex;justify-content:flex-end"><button class="btn btn-sm btn-primary" type="submit">${icon('send', 13)} 保存备注</button></div>
      </form>
    </div>
    <div class="profile-section">
      <div class="profile-section-title">动态记录</div>
      ${timeline(notes.slice(0, 25), { empty: '还没有动态记录' })}
    </div>
  `;

  const content = `
    <div class="candidate-quickbar">
      ${avatar(candidate.name, candidate.avatarColor, 'xl', { starred: candidate.starred })}
      <div class="candidate-quickcopy">
        <div class="candidate-quickline">
          ${badge(candidate.source || '人才库', 'gray')}
          ${activeApp ? stageBadge(activeApp.stage) : badge(candidate.pool ? '人才库' : '未加入流程', candidate.pool ? 'violet' : 'gray')}
          ${candidate.starred ? `<span class="starred" title="重点候选人">${icon('star-filled', 13)}</span>` : ''}
        </div>
        <div class="candidate-quickmeta">
          <span>${esc(candidate.currentTitle || '—')}</span>
          <span>${esc(candidate.currentCompany || '—')}</span>
          ${candidate.city ? `<span>${esc(candidate.city)}</span>` : ''}
          ${candidate.years ? `<span>${candidate.years} 年经验</span>` : ''}
        </div>
        <div class="candidate-quickmeta muted">最近联系 ${candidate.lastContactAt ? esc(relativeTime(candidate.lastContactAt)) : '—'} · 加入人才库 ${esc(formatDate(candidate.createdAt))}</div>
      </div>
      <div class="candidate-quickactions">
        <button class="btn btn-sm btn-primary" type="button" data-arrange-first>${icon('calendar-plus', 13)} 安排面试</button>
        <button class="btn btn-sm btn-secondary" type="button" data-edit-candidate>${icon('edit', 13)} 编辑</button>
      </div>
    </div>

    <div class="profile-tabs">
      <button class="profile-tab ${activeTab === 'overview' ? 'is-active' : ''}" type="button" data-tab="overview">概览</button>
      <button class="profile-tab ${activeTab === 'pipeline' ? 'is-active' : ''}" type="button" data-tab="pipeline">招聘流程 <span class="tab-count">${apps.length}</span></button>
      <button class="profile-tab ${activeTab === 'interviews' ? 'is-active' : ''}" type="button" data-tab="interviews">面试 <span class="tab-count">${allInterviews.length}</span></button>
      <button class="profile-tab ${activeTab === 'offers' ? 'is-active' : ''}" type="button" data-tab="offers">Offer <span class="tab-count">${allOffers.length}</span></button>
      <button class="profile-tab ${activeTab === 'notes' ? 'is-active' : ''}" type="button" data-tab="notes">备注</button>
    </div>
    <div class="profile-content">
      <div class="profile-panel" data-panel="overview">${overviewHTML}</div>
      <div class="profile-panel" data-panel="pipeline" hidden>${pipelineHTML}</div>
      <div class="profile-panel" data-panel="interviews" hidden>${interviewsHTML}</div>
      <div class="profile-panel" data-panel="offers" hidden>${offersHTML}</div>
      <div class="profile-panel" data-panel="notes" hidden>${notesHTML}</div>
    </div>
  `;

  const drawer = openDrawer({
    title: candidate.name,
    subtitle: `${candidate.currentTitle || '—'}${candidate.currentCompany ? ` @ ${candidate.currentCompany}` : ''}`,
    eyebrow: 'TALENT PROFILE',
    size: 'xl',
    headExtra: `
      <button class="icon-btn ${candidate.starred ? 'is-starred' : ''}" type="button" title="重点候选人" data-star-toggle style="color:${candidate.starred ? 'var(--gold)' : ''}">${icon(
        candidate.starred ? 'star-filled' : 'star',
        18
      )}</button>
      <button class="icon-btn" type="button" title="编辑资料" data-header-edit>${icon('edit', 17)}</button>
    `,
    content,
    onMount(panel, layer) {
      const showTab = (tab) => {
        activeTab = tab;
        panel.querySelectorAll('[data-tab]').forEach((btn) => {
          btn.classList.toggle('is-active', btn.dataset.tab === tab);
        });
        panel.querySelectorAll('[data-panel]').forEach((section) => {
          section.hidden = section.dataset.panel !== tab;
        });
      };
      panel.querySelectorAll('[data-tab]').forEach((btn) => {
        btn.addEventListener('click', () => showTab(btn.dataset.tab));
      });

      const reopen = (tab = activeTab) => {
        layer.close();
        setTimeout(() => openCandidateDetail(candidateId, { tab, onClose: options.onClose }), 190);
      };

      const toggleStar = () => {
        toggleCandidateStar(candidateId);
        reopen(activeTab);
      };
      panel.querySelector('[data-star-toggle]')?.addEventListener('click', toggleStar);
      panel.querySelectorAll('[data-header-edit]').forEach((btn) =>
        btn.addEventListener('click', () => openCandidateForm(candidateById(candidateId)))
      );
      panel.querySelectorAll('[data-edit-candidate]').forEach((btn) =>
        btn.addEventListener('click', () => openCandidateForm(candidateById(candidateId)))
      );
      panel.querySelectorAll('[data-add-to-job]').forEach((btn) =>
        btn.addEventListener('click', () => openAddToJob(candidateId))
      );

      const arrange = (appId) => {
        if (!appId) {
          toast('请先把候选人加入一个招聘职位', { type: 'info' });
          openAddToJob(candidateId);
          return;
        }
        openInterviewForm({ applicationId: appId });
      };
      panel.querySelectorAll('[data-arrange-first]').forEach((btn) =>
        btn.addEventListener('click', () => arrange(primaryInterviewApp?.id))
      );
      panel.querySelectorAll('[data-arrange]').forEach((btn) =>
        btn.addEventListener('click', () => arrange(btn.dataset.arrange))
      );

      panel.querySelectorAll('[data-move-app]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const app = applicationById(btn.dataset.moveApp);
          if (!app) return;
          openMoveStage(app.id, () => {
            layer.close();
          });
        });
      });

      panel.querySelectorAll('[data-reject-app]').forEach((btn) => {
        btn.addEventListener('click', () => openRejectForm(btn.dataset.rejectApp));
      });
      panel.querySelectorAll('[data-restore-app]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const yes = await confirmDialog({
            title: '恢复这段招聘流程？',
            message: '候选人会重新回到之前的阶段，并继续出现在招聘流程看板中。',
            confirmLabel: '恢复流程',
          });
          if (!yes) return;
          restoreApplication(btn.dataset.restoreApp);
          toast('流程已恢复');
          reopen('pipeline');
        });
      });
      panel.querySelectorAll('[data-create-offer]').forEach((btn) => {
        btn.addEventListener('click', () => openOfferForm({ applicationId: btn.dataset.createOffer }));
      });
      panel.querySelectorAll('[data-go-interview]').forEach((btn) => {
        btn.addEventListener('click', () => {
          layer.close();
          setTimeout(() => go(`#/interviews?id=${btn.dataset.goInterview}`), 120);
        });
      });
      panel.querySelectorAll('[data-go-offer]').forEach((btn) => {
        btn.addEventListener('click', () => {
          layer.close();
          setTimeout(() => go(`#/offers?id=${btn.dataset.goOffer}`), 120);
        });
      });

      // 备注
      panel.querySelector('[data-note-form]')?.addEventListener('submit', (event) => {
        event.preventDefault();
        const text = new FormData(event.target).get('note')?.toString().trim();
        if (!text) return;
        addCandidateNote(candidateId, text);
        toast('备注已保存');
        reopen('notes');
      });

      // 简历上传
      const input = panel.querySelector('[data-resume-input]');
      const dropzone = panel.querySelector('[data-dropzone]');
      const upload = async (file) => {
        if (!file) return;
        dropzone.classList.add('is-drag');
        dropzone.querySelector('strong').textContent = '正在上传…';
        const result = await uploadResume(candidateId, file);
        if (!result.ok) {
          toast(result.error, { type: 'error' });
          dropzone.classList.remove('is-drag');
          dropzone.querySelector('strong').textContent = '拖拽简历到这里，或点击选择';
          return;
        }
        toast('简历已上传');
        reopen('overview');
      };
      dropzone?.addEventListener('click', (event) => {
        if (event.target.closest('a, button')) return;
        input?.click();
      });
      input?.addEventListener('change', () => {
        upload(input.files[0]);
        input.value = '';
      });
      dropzone?.addEventListener('dragover', (event) => {
        event.preventDefault();
        dropzone.classList.add('is-drag');
      });
      dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('is-drag'));
      dropzone?.addEventListener('drop', (event) => {
        event.preventDefault();
        dropzone.classList.remove('is-drag');
        upload(event.dataTransfer.files[0]);
      });

      panel.querySelectorAll('[data-delete-file]').forEach((btn) => {
        btn.addEventListener('click', async (event) => {
          event.stopPropagation();
          const fileRecord = candidateById(candidateId)?.resumeFiles.find(
            (file) => file.id === btn.dataset.deleteFile
          );
          if (!fileRecord) return;
          const yes = await confirmDialog({
            title: '删除这份简历附件？',
            message: `「${fileRecord.name}」将从候选人档案中移除，并删除本机保存的文件。`,
            confirmLabel: '删除附件',
            danger: true,
          });
          if (!yes) return;
          await deleteResume(candidateId, fileRecord);
          toast('附件已删除');
          reopen('overview');
        });
      });

      panel.querySelectorAll('.copy-btn').forEach((btn) => {
        btn.addEventListener('click', async (event) => {
          event.stopPropagation();
          const ok = await copyText(btn.dataset.copy || '');
          toast(ok ? '已复制' : '复制失败，请手动选择', { type: ok ? 'success' : 'error' });
        });
      });

      showTab(activeTab);
    },
  });
  if (options.onClose) drawer.onClose = options.onClose;
  return drawer;
}

function contactItem(iconName, label, value, scheme) {
  if (!value) return '';
  const href = scheme === 'tel' ? `tel:${value.replace(/\s/g, '')}` : scheme === 'mailto' ? `mailto:${value}` : '';
  return `<div class="contact-item">
    ${icon(iconName, 14)}
    ${href ? `<a href="${esc(href)}" class="truncate">${esc(value)}</a>` : `<span>${esc(value)}</span>`}
    <button class="copy-btn" type="button" title="复制${esc(label)}" data-copy="${esc(value)}">${icon('copy', 12)}</button>
  </div>`;
}

function openMoveStage(applicationId, onDone) {
  const app = applicationById(applicationId);
  if (!app) return;
  const candidate = candidateById(app.candidateId);
  openModal({
    title: '推进招聘流程',
    subtitle: `${candidate?.name || '候选人'} · 当前 ${stageLabel(app.stage)}`,
    eyebrow: 'MOVE STAGE',
    size: 'sm',
    content: `
      <form id="move-stage-form" class="form-stack">
        ${formField({
          label: '移动到阶段',
          name: 'stage',
          type: 'select',
          value: PIPELINE[Math.min(stageIndex(app.stage) + 1, PIPELINE.length - 1)]?.key || app.stage,
          options: PIPELINE.map((stage) => ({ value: stage.key, label: stage.label })),
        })}
        ${formField({
          label: '推进说明（可选）',
          name: 'note',
          type: 'textarea',
          rows: 3,
          placeholder: '例如：一面通过，沟通清晰，进入二面。',
        })}
        ${
          stageIndex(app.stage) >= 5
            ? `<div class="inline-note">${icon('info', 13)} 进入 Offer / 待入职阶段后，可以在 Offer 与入职页面继续完善后续流程。</div>`
            : ''
        }
      </form>
    `,
    footer: `<button class="btn btn-ghost" type="button" data-cancel>取消</button><button class="btn btn-primary" type="submit" form="move-stage-form">确认推进</button>`,
    onMount(modal, layer) {
      modal.querySelector('[data-cancel]').addEventListener('click', () => layer.close());
      modal.querySelector('#move-stage-form').addEventListener('submit', (event) => {
        event.preventDefault();
        const raw = Object.fromEntries(new FormData(event.target).entries());
        const result = moveApplication(applicationId, raw.stage, String(raw.note || '').trim());
        if (!result.ok) {
          toast(result.error || '推进失败', { type: 'error' });
          return;
        }
        layer.close();
        toast(`已推进到「${stageLabel(raw.stage)}」`);
        setTimeout(() => {
          onDone?.();
          document.dispatchEvent(new CustomEvent('shicai:refresh'));
        }, 30);
      });
    },
  });
}
