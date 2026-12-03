import {
  createSeedState,
  createEmptyState,
  PIPELINE,
  STAGE_INDEX,
  STAGE_LABELS,
  DEFAULT_ONBOARDING_ITEMS,
  AVATAR_COLORS,
  APP_VERSION,
  STATE_VERSION,
} from './data.js';
import { uid, formatDateInput, scoreOfFeedback } from './utils.js';

const MIRROR_KEY = 'shicai_workbench_mirror_v1';
const SAVE_DELAY = 280;

let state = null;
let offline = false;
let statusValue = 'loading';
let lastSavedAt = null;
let saveTimer = null;
let saveInFlight = null;
let saveQueued = false;
let initialized = false;
const statusListeners = new Set();

/* ---------------- 初始化与持久化 ---------------- */

function normalizeState(raw) {
  const empty = createEmptyState();
  const next = {
    ...empty,
    ...raw,
    version: STATE_VERSION,
    settings: { ...empty.settings, ...(raw?.settings || {}) },
    meta: { ...empty.meta, ...(raw?.meta || {}) },
    jobs: Array.isArray(raw?.jobs) ? raw.jobs : [],
    candidates: Array.isArray(raw?.candidates) ? raw.candidates : [],
    applications: Array.isArray(raw?.applications) ? raw.applications : [],
    interviews: Array.isArray(raw?.interviews) ? raw.interviews : [],
    offers: Array.isArray(raw?.offers) ? raw.offers : [],
    onboardings: Array.isArray(raw?.onboardings) ? raw.onboardings : [],
    tasks: Array.isArray(raw?.tasks) ? raw.tasks : [],
    activities: Array.isArray(raw?.activities) ? raw.activities : [],
  };
  next.meta.appVersion = APP_VERSION;
  next.meta.demo = Boolean(next.meta.demo);
  for (const candidate of next.candidates) {
    candidate.tags ||= [];
    candidate.skills ||= [];
    candidate.resumeFiles ||= [];
    candidate.links ||= [];
    candidate.starred = Boolean(candidate.starred);
    candidate.avatarColor ||= AVATAR_COLORS[0];
  }
  for (const application of next.applications) {
    application.stageHistory ||= [];
    application.status ||= 'active';
    application.score = application.score ?? null;
  }
  for (const onboarding of next.onboardings) {
    onboarding.items ||= [];
  }
  return next;
}

function mirrorLocal() {
  if (!state) return;
  try {
    localStorage.setItem(
      MIRROR_KEY,
      JSON.stringify({ savedLocallyAt: new Date().toISOString(), state })
    );
  } catch {
    /* localStorage 容量不足或隐私模式不可用时静默降级，服务端文件仍是主存储。 */
  }
}

function readMirror() {
  try {
    const raw = localStorage.getItem(MIRROR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.state ? parsed : null;
  } catch {
    return null;
  }
}

function statusPayload(extra = {}) {
  return {
    status: statusValue,
    offline,
    lastSavedAt,
    error: '',
    ...extra,
  };
}

function emitStatus(extra = {}) {
  const payload = statusPayload(extra);
  for (const listener of statusListeners) {
    try {
      listener(payload);
    } catch (err) {
      console.error('[store] status listener', err);
    }
  }
}

function setStatus(next, extra = {}) {
  statusValue = next;
  emitStatus(extra);
}

export function subscribeStatus(listener) {
  statusListeners.add(listener);
  listener(statusPayload());
  return () => statusListeners.delete(listener);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      ...(options.body && !(options.body instanceof Blob) ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  }
  if (!response.ok) {
    const error = new Error(data?.error || `请求失败（${response.status}）`);
    error.status = response.status;
    throw error;
  }
  return data;
}

export async function initStore() {
  if (initialized) return state;
  initialized = true;
  let serverData = null;
  try {
    serverData = await api('/api/state');
  } catch (err) {
    offline = true;
    statusValue = 'offline';
    const mirror = readMirror();
    state = mirror ? normalizeState(mirror.state) : normalizeState(createSeedState());
    if (mirror?.savedLocallyAt) lastSavedAt = mirror.savedLocallyAt;
    mirrorLocal();
    initialized = true;
    emitStatus({ error: '无法连接本地服务，修改暂存在浏览器中。' });
    return state;
  }

  if (serverData?.exists && serverData.state) {
    state = normalizeState(serverData.state);
    lastSavedAt = serverData.savedAt || state.meta?.savedAt || null;
    offline = false;
    statusValue = 'saved';
    emitStatus();
  } else {
    const mirror = readMirror();
    if (mirror?.state?.meta && mirror.state.meta.demo === false) {
      state = normalizeState(mirror.state);
      lastSavedAt = mirror.savedLocallyAt || null;
    } else {
      state = normalizeState(createSeedState());
    }
    const result = await saveNow();
    if (!result.ok) {
      offline = true;
      statusValue = 'offline';
      emitStatus({ error: '首次数据暂存在浏览器中。' });
    }
  }
  return state;
}

export function getState() {
  return state;
}

export function isOffline() {
  return offline;
}

export function getStatus() {
  return statusPayload();
}

export async function saveNow() {
  if (!state) return { ok: false };
  if (saveInFlight) {
    saveQueued = true;
    return saveInFlight;
  }
  clearTimeout(saveTimer);
  saveTimer = null;
  saveInFlight = (async () => {
    let result = { ok: true };
    do {
      saveQueued = false;
      setStatus('saving');
      const snapshot = JSON.stringify({ state });
      try {
        const response = await fetch('/api/state', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: snapshot,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data?.error || '保存失败');
        offline = false;
        lastSavedAt = data.savedAt || new Date().toISOString();
        state.meta.savedAt = lastSavedAt;
        mirrorLocal();
        statusValue = 'saved';
        emitStatus();
        result = { ok: true, savedAt: lastSavedAt };
      } catch (err) {
        offline = true;
        statusValue = 'offline';
        emitStatus({ error: '本地服务未响应，数据已暂存在浏览器。' });
        result = { ok: false, error: err.message };
        break;
      }
    } while (saveQueued);
    return result;
  })();

  try {
    return await saveInFlight;
  } finally {
    saveInFlight = null;
  }
}

export async function retryConnection() {
  return saveNow();
}

function scheduleSave() {
  clearTimeout(saveTimer);
  statusValue = 'saving';
  emitStatus();
  saveTimer = setTimeout(() => {
    saveNow();
  }, SAVE_DELAY);
}

export function commit(mutator, options = {}) {
  if (!state) return state;
  mutator(state);
  state.meta.updatedAt = new Date().toISOString();
  mirrorLocal();
  if (options.save !== false) scheduleSave();
  return state;
}

export function addActivity(type, text, { candidateId = '', jobId = '', applicationId = '', actor = null } = {}) {
  if (!state) return;
  state.activities.unshift({
    id: uid('act'),
    at: new Date().toISOString(),
    type,
    text,
    candidateId,
    jobId,
    applicationId,
    actor: actor || state.settings.hrName || '我',
  });
  if (state.activities.length > 800) state.activities.length = 800;
}

export function logAndCommit(type, text, refs, extraMutator) {
  return commit((draft) => {
    addActivity(type, text, refs);
    if (extraMutator) extraMutator(draft);
  });
}

/* ---------------- 查询选择器 ---------------- */

export function jobById(id) {
  return state?.jobs.find((job) => job.id === id) || null;
}

export function candidateById(id) {
  return state?.candidates.find((candidate) => candidate.id === id) || null;
}

export function applicationById(id) {
  return state?.applications.find((application) => application.id === id) || null;
}

export function interviewById(id) {
  return state?.interviews.find((interview) => interview.id === id) || null;
}

export function offerById(id) {
  return state?.offers.find((offer) => offer.id === id) || null;
}

export function onboardingById(id) {
  return state?.onboardings.find((item) => item.id === id) || null;
}

export function taskById(id) {
  return state?.tasks.find((task) => task.id === id) || null;
}

export function getOpenJobs() {
  return (state?.jobs || []).filter((job) => job.status === '招聘中');
}

export function getActiveApplications() {
  return (state?.applications || []).filter((app) => app.status === 'active' && app.stage !== 'hired');
}

export function getPipelineApplications() {
  return (state?.applications || []).filter((app) => app.status !== 'withdrawn');
}

export function getApplicationsForJob(jobId) {
  return (state?.applications || []).filter((app) => app.jobId === jobId);
}

export function getApplicationsForCandidate(candidateId) {
  return (state?.applications || []).filter((app) => app.candidateId === candidateId);
}

export function getInterviewsForApplication(applicationId) {
  return (state?.interviews || []).filter((item) => item.applicationId === applicationId);
}

export function getOffersForApplication(applicationId) {
  return (state?.offers || []).filter((item) => item.applicationId === applicationId);
}

export function getOnboardingForApplication(applicationId) {
  return (state?.onboardings || []).find((item) => item.applicationId === applicationId) || null;
}

export function getUpcomingInterviews(limit) {
  const now = Date.now();
  const items = (state?.interviews || [])
    .filter((item) => item.status !== '已取消' && new Date(item.scheduledAt).getTime() >= now - 30 * 60000)
    .sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  return typeof limit === 'number' ? items.slice(0, limit) : items;
}

export function getInterviewsNeedingFeedback() {
  return (state?.interviews || [])
    .filter((item) => item.status !== '已取消' && !item.feedback)
    .filter((item) => new Date(item.scheduledAt).getTime() < Date.now())
    .sort((a, b) => new Date(b.scheduledAt) - new Date(a.scheduledAt));
}

export function getActiveOffers() {
  return (state?.offers || []).filter((offer) => !['已拒绝', '已入职'].includes(offer.status));
}

export function getOpenTasks() {
  return (state?.tasks || []).filter((task) => !task.done);
}

export function getTodayTasks() {
  const today = formatDateInput();
  return (state?.tasks || []).filter((task) => !task.done && task.dueDate === today);
}

export function getApplicationScore(application) {
  if (application?.score) return application.score;
  const interviews = getInterviewsForApplication(application.id).filter((i) => i.feedback);
  const scores = interviews.map((item) => scoreOfFeedback(item.feedback)).filter(Boolean);
  return scores.length ? Number((scores.reduce((a, b) => a + b, 0) / scores.length).toFixed(1)) : null;
}

export function getStageDurationDays(application) {
  const history = application?.stageHistory || [];
  if (!history.length) return 0;
  const last = history[history.length - 1];
  return Math.max(0, Math.floor((Date.now() - new Date(last.at).getTime()) / 86400000));
}

export function getApplicationCountsByStage(jobId = null) {
  const apps = getPipelineApplications().filter(
    (app) => app.status === 'active' && (!jobId || app.jobId === jobId)
  );
  const counts = Object.fromEntries(PIPELINE.map((stage) => [stage.key, 0]));
  for (const app of apps) {
    if (counts[app.stage] !== undefined) counts[app.stage] += 1;
  }
  return counts;
}

export function getJobHiredCount(jobId) {
  return (state?.applications || []).filter((app) => app.jobId === jobId && app.status === 'hired').length;
}

export function getJobDraftCandidatesCount(jobId) {
  return (state?.applications || []).filter(
    (app) => app.jobId === jobId && app.status === 'active' && app.stage !== 'hired'
  ).length;
}

export function getRecentActivities(limit = 8) {
  return [...(state?.activities || [])]
    .sort((a, b) => new Date(b.at) - new Date(a.at))
    .slice(0, limit);
}

export function getAttentionItems() {
  const items = [];
  const today = formatDateInput();
  const interviews = getInterviewsNeedingFeedback();
  for (const interview of interviews.slice(0, 3)) {
    const app = applicationById(interview.applicationId);
    const candidate = candidateById(app?.candidateId);
    if (!app || !candidate) continue;
    items.push({
      id: `feedback-${interview.id}`,
      type: 'feedback',
      severity: 'high',
      title: `待填写 ${candidate.name} 的面试反馈`,
      meta: `${interview.round} · ${formatInterviewWhen(interview.scheduledAt)}`,
      route: `#/interviews?id=${interview.id}`,
    });
  }
  const expiring = (state?.offers || []).filter((offer) => {
    if (offer.status !== '已发出') return false;
    const days = Math.ceil((new Date(`${offer.expiresAt}T23:59:59`) - Date.now()) / 86400000);
    return days <= 4;
  });
  for (const offer of expiring) {
    const app = applicationById(offer.applicationId);
    const candidate = candidateById(app?.candidateId);
    if (!candidate) continue;
    const days = Math.ceil((new Date(`${offer.expiresAt}T23:59:59`) - Date.now()) / 86400000);
    items.push({
      id: `offer-${offer.id}`,
      type: 'offer',
      severity: 'high',
      title: `${candidate.name} 的 Offer ${days <= 0 ? '已到期' : `${days} 天后到期`}`,
      meta: offer.status,
      route: `#/offers?id=${offer.id}`,
    });
  }
  for (const onboarding of state?.onboardings || []) {
    if (onboarding.status === '已完成') continue;
    const days = Math.ceil((new Date(`${onboarding.startDate}T00:00:00`) - new Date(`${today}T00:00:00`)) / 86400000);
    if (days < 0 || days > 7) continue;
    const app = applicationById(onboarding.applicationId);
    const candidate = candidateById(app?.candidateId);
    if (!candidate) continue;
    items.push({
      id: `onboarding-${onboarding.id}`,
      type: 'onboarding',
      severity: days <= 2 ? 'high' : 'normal',
      title: `${candidate.name} ${days <= 0 ? '今天入职' : `${days} 天后入职`}`,
      meta: `入职准备 ${onboarding.items.filter((i) => i.done).length}/${onboarding.items.length}`,
      route: `#/onboarding?id=${onboarding.id}`,
    });
  }
  const staleApps = getActiveApplications()
    .filter((app) => {
      if (['onboarding', 'offer'].includes(app.stage)) return false;
      return Date.now() - new Date(app.updatedAt).getTime() > 7 * 86400000;
    })
    .sort((a, b) => new Date(a.updatedAt) - new Date(b.updatedAt));
  for (const app of staleApps.slice(0, 2)) {
    const candidate = candidateById(app.candidateId);
    const job = jobById(app.jobId);
    if (!candidate) continue;
    const days = Math.floor((Date.now() - new Date(app.updatedAt).getTime()) / 86400000);
    items.push({
      id: `stale-${app.id}`,
      type: 'stale',
      severity: 'normal',
      title: `${candidate.name} 已停留 ${days} 天未推进`,
      meta: `${job?.title || '职位'} · ${STAGE_LABELS[app.stage] || app.stage}`,
      route: `#/candidates?id=${candidate.id}`,
    });
  }
  return items.slice(0, 6);
}

function formatInterviewWhen(iso) {
  const date = new Date(iso);
  return `${date.getMonth() + 1}月${date.getDate()}日 ${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/* ---------------- 职位 ---------------- */

export function createJob(data) {
  const job = {
    id: uid('job'),
    title: data.title || '未命名职位',
    department: data.department || '',
    location: data.location || '',
    workMode: data.workMode || '混合办公',
    employmentType: data.employmentType || '全职',
    level: data.level || '',
    headcount: Number(data.headcount) || 1,
    priority: data.priority || '中',
    status: data.status || '招聘中',
    owner: data.owner || state.settings.hrName,
    salaryMin: Number(data.salaryMin) || 0,
    salaryMax: Number(data.salaryMax) || 0,
    salaryMonths: Number(data.salaryMonths) || 13,
    targetDate: data.targetDate || '',
    createdAt: new Date().toISOString(),
    tags: Array.isArray(data.tags) ? data.tags : [],
    description: data.description || '',
    requirements: Array.isArray(data.requirements) ? data.requirements : [],
    closedReason: '',
  };
  commit((draft) => {
    draft.jobs.unshift(job);
    addActivity('job', `创建职位「${job.title}」`, { jobId: job.id });
  });
  return job;
}

export function updateJob(id, patch) {
  const job = jobById(id);
  if (!job) return null;
  commit((draft) => {
    const target = draft.jobs.find((item) => item.id === id);
    if (!target) return;
    Object.assign(target, patch);
    if (patch.status === '已关闭' && !target.closedReason) target.closedReason = patch.closedReason || '职位已关闭';
    addActivity('job', `更新职位「${target.title}」`, { jobId: id });
  });
  return jobById(id);
}

/* ---------------- 候选人 & 申请流程 ---------------- */

export function createCandidate(data) {
  const candidate = {
    id: uid('cand'),
    name: data.name || '未命名候选人',
    gender: data.gender || '',
    phone: data.phone || '',
    email: data.email || '',
    city: data.city || '',
    currentCompany: data.currentCompany || '',
    currentTitle: data.currentTitle || '',
    years: Number(data.years) || 0,
    education: data.education || { school: '', degree: '', major: '', year: '' },
    expectedSalary: data.expectedSalary || '',
    noticePeriod: data.noticePeriod || '',
    source: data.source || '其他',
    tags: Array.isArray(data.tags) ? data.tags : [],
    skills: Array.isArray(data.skills) ? data.skills : [],
    summary: data.summary || '',
    links: Array.isArray(data.links) ? data.links : [],
    avatarColor: data.avatarColor || AVATAR_COLORS[0],
    starred: Boolean(data.starred),
    pool: data.pool !== undefined ? Boolean(data.pool) : !data.jobId,
    owner: data.owner || state.settings.hrName,
    createdAt: new Date().toISOString(),
    lastContactAt: new Date().toISOString(),
    resumeFiles: [],
  };
  let application = null;
  commit((draft) => {
    draft.candidates.unshift(candidate);
    if (data.jobId) {
      application = buildApplicationRecord({
        candidateId: candidate.id,
        jobId: data.jobId,
        stage: data.stage || 'screening',
        source: candidate.source,
      });
      draft.applications.unshift(application);
      candidate.pool = false;
    }
    addActivity('candidate', `添加候选人「${candidate.name}」${data.jobId ? '并加入招聘流程' : '到人才库'}`, {
      candidateId: candidate.id,
      jobId: data.jobId || '',
      applicationId: application?.id || '',
    });
  });
  return { candidate, application };
}

export function importCandidates(records = []) {
  const created = [];
  const skipped = [];
  const errors = [];
  const seenPhones = new Set(
    (state?.candidates || []).map((item) => String(item.phone || '').replace(/\s/g, '')).filter(Boolean)
  );
  const seenEmails = new Set(
    (state?.candidates || []).map((item) => String(item.email || '').toLowerCase()).filter(Boolean)
  );
  for (const record of records) {
    const name = String(record.name || '').trim();
    if (!name) {
      errors.push('存在姓名为空的行，已跳过');
      continue;
    }
    const phoneKey = String(record.phone || '').replace(/\s/g, '');
    const emailKey = String(record.email || '').toLowerCase();
    if ((phoneKey && seenPhones.has(phoneKey)) || (emailKey && seenEmails.has(emailKey))) {
      skipped.push(`${name}（手机号或邮箱已存在）`);
      continue;
    }
    const candidate = {
      id: uid('cand'),
      name,
      gender: '',
      phone: String(record.phone || '').trim(),
      email: String(record.email || '').trim(),
      city: String(record.city || '').trim(),
      currentCompany: String(record.currentCompany || '').trim(),
      currentTitle: String(record.currentTitle || '').trim(),
      years: Number(record.years) || 0,
      education: { school: '', degree: '', major: '', year: '' },
      expectedSalary: String(record.expectedSalary || '').trim(),
      noticePeriod: '',
      source: record.source || '其他',
      tags: Array.isArray(record.tags) ? record.tags : [],
      skills: [],
      summary: String(record.summary || '').trim(),
      links: [],
      avatarColor: AVATAR_COLORS[created.length % AVATAR_COLORS.length],
      starred: false,
      pool: !record.jobId,
      owner: state.settings.hrName,
      createdAt: new Date().toISOString(),
      lastContactAt: new Date().toISOString(),
      resumeFiles: [],
    };
    created.push({ candidate, jobId: record.jobId || '', stage: record.stage || 'screening' });
    if (phoneKey) seenPhones.add(phoneKey);
    if (emailKey) seenEmails.add(emailKey);
  }
  if (created.length) {
    commit((draft) => {
      for (const item of created) {
        draft.candidates.unshift(item.candidate);
        if (item.jobId && jobById(item.jobId)) {
          const application = buildApplicationRecord({
            candidateId: item.candidate.id,
            jobId: item.jobId,
            stage: item.stage,
            source: item.candidate.source,
          });
          draft.applications.unshift(application);
          item.candidate.pool = false;
        }
      }
      addActivity('candidate', `批量导入 ${created.length} 位候选人${skipped.length ? `，跳过 ${skipped.length} 位重复数据` : ''}`);
    });
  }
  return { created: created.length, skipped, errors };
}

export function updateCandidate(id, patch) {
  const candidate = candidateById(id);
  if (!candidate) return null;
  commit((draft) => {
    const target = draft.candidates.find((item) => item.id === id);
    if (!target) return;
    Object.assign(target, patch);
    target.lastContactAt = new Date().toISOString();
    addActivity('candidate', `更新候选人「${target.name}」资料`, { candidateId: id });
  });
  return candidateById(id);
}

export function addCandidateNote(candidateId, text) {
  const candidate = candidateById(candidateId);
  if (!candidate || !text.trim()) return;
  const app = getApplicationsForCandidate(candidateId).find((item) => item.status === 'active');
  commit((draft) => {
    addActivity('note', text.trim(), {
      candidateId,
      jobId: app?.jobId || '',
      applicationId: app?.id || '',
    });
    const target = draft.candidates.find((item) => item.id === candidateId);
    if (target) target.lastContactAt = new Date().toISOString();
  });
}

export function toggleCandidateStar(id) {
  const candidate = candidateById(id);
  if (!candidate) return;
  commit((draft) => {
    const target = draft.candidates.find((item) => item.id === id);
    if (target) target.starred = !target.starred;
  });
}

function buildApplicationRecord({ candidateId, jobId, stage = 'screening', source = '', score = null }) {
  const now = new Date().toISOString();
  return {
    id: uid('app'),
    candidateId,
    jobId,
    stage,
    status: stage === 'hired' ? 'hired' : 'active',
    score,
    source,
    owner: state.settings.hrName,
    appliedAt: now,
    updatedAt: now,
    stageHistory: [{ stage, at: now, note: '加入招聘流程' }],
    rejectReason: '',
    rejectedAt: null,
    hiredAt: stage === 'hired' ? now : null,
  };
}

export function addApplication({ candidateId, jobId, stage = 'screening', source = '' }) {
  const candidate = candidateById(candidateId);
  const job = jobById(jobId);
  if (!candidate || !job) return { ok: false, error: '候选人或职位不存在' };
  if (getApplicationsForCandidate(candidateId).some((app) => app.jobId === jobId && app.status === 'active')) {
    return { ok: false, error: '该候选人已在当前职位的流程中' };
  }
  const app = buildApplicationRecord({ candidateId, jobId, stage, source: source || candidate.source });
  commit((draft) => {
    draft.applications.unshift(app);
    const target = draft.candidates.find((item) => item.id === candidateId);
    if (target) {
      target.pool = false;
      target.lastContactAt = new Date().toISOString();
    }
    addActivity('stage', `${candidate.name} 加入「${job.title}」招聘流程`, {
      candidateId,
      jobId,
      applicationId: app.id,
    });
  });
  return { ok: true, application: app };
}

export function moveApplication(applicationId, stage, note = '') {
  const app = applicationById(applicationId);
  if (!app) return { ok: false, error: '流程不存在' };
  if (app.stage === stage) return { ok: true, unchanged: true };
  const candidate = candidateById(app.candidateId);
  const job = jobById(app.jobId);
  const now = new Date().toISOString();
  commit((draft) => {
    const target = draft.applications.find((item) => item.id === applicationId);
    if (!target) return;
    target.stage = stage;
    target.updatedAt = now;
    target.stageHistory.push({ stage, at: now, note });
    if (stage === 'hired') {
      target.status = 'hired';
      target.hiredAt = now;
    } else {
      target.status = 'active';
      target.hiredAt = null;
    }
    addActivity('stage', `${candidate?.name || '候选人'} 进入「${STAGE_LABELS[stage] || stage}」${note ? `：${note}` : ''}`, {
      candidateId: app.candidateId,
      jobId: app.jobId,
      applicationId,
    });
  });
  return { ok: true, previousStage: app.stage };
}

export function rejectApplication(applicationId, reason = '其他', note = '') {
  const app = applicationById(applicationId);
  if (!app) return { ok: false, error: '流程不存在' };
  const candidate = candidateById(app.candidateId);
  const job = jobById(app.jobId);
  const now = new Date().toISOString();
  commit((draft) => {
    const target = draft.applications.find((item) => item.id === applicationId);
    if (!target) return;
    target.status = 'rejected';
    target.rejectedAt = now;
    target.rejectReason = reason;
    target.updatedAt = now;
    addActivity('reject', `${candidate?.name || '候选人'} 暂时淘汰：${reason}${note ? ` · ${note}` : ''}`, {
      candidateId: app.candidateId,
      jobId: app.jobId,
      applicationId,
    });
  });
  return { ok: true };
}

export function restoreApplication(applicationId) {
  const app = applicationById(applicationId);
  if (!app) return { ok: false };
  const candidate = candidateById(app.candidateId);
  commit((draft) => {
    const target = draft.applications.find((item) => item.id === applicationId);
    if (!target) return;
    target.status = 'active';
    target.rejectedAt = null;
    target.rejectReason = '';
    target.updatedAt = new Date().toISOString();
    addActivity('stage', `${candidate?.name || '候选人'} 已恢复到招聘流程`, {
      candidateId: app.candidateId,
      jobId: app.jobId,
      applicationId,
    });
  });
  return { ok: true };
}

export function updateApplicationScore(applicationId, score) {
  const app = applicationById(applicationId);
  if (!app) return;
  commit((draft) => {
    const target = draft.applications.find((item) => item.id === applicationId);
    if (target) target.score = score ? Number(score) : null;
  });
}

/* ---------------- 简历附件 ---------------- */

export async function uploadResume(candidateId, file) {
  if (!file) return { ok: false, error: '未选择文件' };
  if (file.size > 15 * 1024 * 1024) return { ok: false, error: '文件不能超过 15MB' };
  const allowed = ['pdf', 'doc', 'docx'];
  const ext = file.name.split('.').pop()?.toLowerCase();
  if (!allowed.includes(ext)) return { ok: false, error: '请上传 PDF / Word 格式的简历' };
  try {
    const response = await fetch(`/api/files?name=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      headers: {
        'Content-Type': file.type || 'application/octet-stream',
        'X-File-Name': encodeURIComponent(file.name),
      },
      body: file,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.error || '上传失败');
    commit((draft) => {
      const candidate = draft.candidates.find((item) => item.id === candidateId);
      if (candidate) candidate.resumeFiles.push(data);
      addActivity('file', `上传简历附件「${file.name}」`, { candidateId });
    });
    return { ok: true, file: data };
  } catch (err) {
    return { ok: false, error: err.message || '上传失败' };
  }
}

export async function deleteResume(candidateId, fileRecord) {
  if (fileRecord.storedName) {
    await fetch(`/api/files/${encodeURIComponent(fileRecord.storedName)}`, { method: 'DELETE' }).catch(() => {});
  }
  commit((draft) => {
    const candidate = draft.candidates.find((item) => item.id === candidateId);
    if (candidate) candidate.resumeFiles = candidate.resumeFiles.filter((item) => item.id !== fileRecord.id);
    addActivity('file', `删除简历附件「${fileRecord.name}」`, { candidateId });
  });
}

/* ---------------- 面试 ---------------- */

export function findInterviewConflict(interviewer, scheduledAt, duration, excludeId = null) {
  const people = String(interviewer || '')
    .split(/[/、,，]/)
    .map((name) => name.trim())
    .filter(Boolean);
  if (!people.length) return null;
  const start = new Date(scheduledAt).getTime();
  const end = start + (Number(duration) || 45) * 60000;
  for (const interview of state?.interviews || []) {
    if (interview.id === excludeId || interview.status === '已取消') continue;
    const otherStart = new Date(interview.scheduledAt).getTime();
    const otherEnd = otherStart + (Number(interview.duration) || 45) * 60000;
    if (start < otherEnd && end > otherStart) {
      const otherPeople = String(interview.interviewer || '')
        .split(/[/、,，]/)
        .map((name) => name.trim());
      const overlap = people.find((name) => otherPeople.includes(name));
      if (overlap) return { interview, person: overlap };
    }
  }
  return null;
}

export function createInterview(data) {
  const app = applicationById(data.applicationId);
  if (!app) return { ok: false, error: '请选择候选人流程' };
  const conflict = findInterviewConflict(data.interviewer, data.scheduledAt, data.duration);
  if (conflict) {
    return {
      ok: false,
      error: `${conflict.person} 在 ${formatInterviewWhen(conflict.interview.scheduledAt)} 已有面试安排，请调整时间。`,
      conflict,
    };
  }
  const candidate = candidateById(app.candidateId);
  const job = jobById(app.jobId);
  const interview = {
    id: uid('int'),
    applicationId: app.id,
    round: data.round || '一面',
    type: data.type || '视频面试',
    scheduledAt: new Date(data.scheduledAt).toISOString(),
    duration: Number(data.duration) || 45,
    interviewer: data.interviewer || state.settings.hrName,
    location: data.location || '',
    meetingUrl: data.meetingUrl || '',
    status: data.status || '待确认',
    feedback: null,
    createdAt: new Date().toISOString(),
    notes: data.notes || '',
  };
  commit((draft) => {
    draft.interviews.push(interview);
    addActivity('interview', `为 ${candidate?.name || '候选人'} 安排「${job?.title || ''}」${interview.round}`, {
      candidateId: app.candidateId,
      jobId: app.jobId,
      applicationId: app.id,
    });
  });
  return { ok: true, interview };
}

export function updateInterview(id, patch) {
  const interview = interviewById(id);
  if (!interview) return { ok: false };
  if (patch.scheduledAt || patch.duration || patch.interviewer) {
    const conflict = findInterviewConflict(
      patch.interviewer ?? interview.interviewer,
      patch.scheduledAt ?? interview.scheduledAt,
      patch.duration ?? interview.duration,
      id
    );
    if (conflict) return { ok: false, error: `${conflict.person} 在该时段已有其他面试。` };
  }
  commit((draft) => {
    const target = draft.interviews.find((item) => item.id === id);
    if (target) Object.assign(target, patch);
  });
  return { ok: true };
}

export function setInterviewStatus(id, status) {
  const interview = interviewById(id);
  if (!interview) return;
  const app = applicationById(interview.applicationId);
  const candidate = candidateById(app?.candidateId);
  commit((draft) => {
    const target = draft.interviews.find((item) => item.id === id);
    if (!target) return;
    target.status = status;
    addActivity('interview', `${candidate?.name || '候选人'} 的${target.round}已标记为「${status}」`, {
      candidateId: app?.candidateId || '',
      jobId: app?.jobId || '',
      applicationId: interview.applicationId,
    });
  });
}

export function submitInterviewFeedback(id, feedback) {
  const interview = interviewById(id);
  if (!interview) return { ok: false };
  const app = applicationById(interview.applicationId);
  const candidate = candidateById(app?.candidateId);
  const score = scoreOfFeedback(feedback);
  commit((draft) => {
    const target = draft.interviews.find((item) => item.id === id);
    if (!target) return;
    target.feedback = { ...feedback, submittedAt: new Date().toISOString() };
    target.status = '已完成';
    const application = draft.applications.find((item) => item.id === interview.applicationId);
    if (application && score) {
      const priorScores = (draft.interviews || [])
        .filter((item) => item.applicationId === application.id && item.id !== id && item.feedback)
        .map((item) => scoreOfFeedback(item.feedback))
        .filter(Boolean);
      application.score = Number(((score + priorScores.reduce((a, b) => a + b, 0)) / (1 + priorScores.length)).toFixed(1));
    }
    addActivity('feedback', `${candidate?.name || '候选人'} ${target.round}反馈：${feedback.recommendation}，综合 ${score || '—'} 分`, {
      candidateId: app?.candidateId || '',
      jobId: app?.jobId || '',
      applicationId: interview.applicationId,
    });
  });
  return { ok: true };
}

/* ---------------- Offer ---------------- */

export function createOffer(data) {
  const app = applicationById(data.applicationId);
  if (!app) return { ok: false, error: '请选择候选人流程' };
  if ((state.offers || []).some((offer) => offer.applicationId === app.id && !['已拒绝'].includes(offer.status))) {
    return { ok: false, error: '该候选人已有进行中的 Offer' };
  }
  const candidate = candidateById(app.candidateId);
  const job = jobById(app.jobId);
  const now = new Date().toISOString();
  const offer = {
    id: uid('offer'),
    applicationId: app.id,
    baseSalary: Number(data.baseSalary) || 0,
    months: Number(data.months) || 13,
    bonus: Number(data.bonus) || 0,
    equity: data.equity || '',
    startDate: data.startDate || formatDateInput(new Date(Date.now() + 14 * 86400000)),
    expiresAt: data.expiresAt || formatDateInput(new Date(Date.now() + 7 * 86400000)),
    status: data.status || '草稿',
    approver: data.approver || '',
    approvedAt: data.status && ['已发出', '已接受', '已入职'].includes(data.status) ? now : null,
    notes: data.notes || '',
    createdAt: now,
    updatedAt: now,
  };
  commit((draft) => {
    draft.offers.unshift(offer);
    const application = draft.applications.find((item) => item.id === app.id);
    if (application && !['offer', 'onboarding', 'hired'].includes(application.stage)) {
      application.stage = 'offer';
      application.updatedAt = now;
      application.stageHistory.push({ stage: 'offer', at: now, note: '创建 Offer' });
    }
    addActivity('offer', `为 ${candidate?.name || '候选人'} 创建「${job?.title || ''}」Offer（${offer.status}）`, {
      candidateId: app.candidateId,
      jobId: app.jobId,
      applicationId: app.id,
    });
  });
  return { ok: true, offer };
}

export function updateOffer(id, patch) {
  const offer = offerById(id);
  if (!offer) return null;
  commit((draft) => {
    const target = draft.offers.find((item) => item.id === id);
    if (target) {
      Object.assign(target, patch);
      target.updatedAt = new Date().toISOString();
    }
  });
  return offerById(id);
}

function addDaysToDateString(dateString, offset) {
  const date = new Date(`${dateString}T00:00:00`);
  date.setDate(date.getDate() + offset);
  return formatDateInput(date);
}

function ensureOnboardingRecord(draft, application, offer, actorName) {
  const existing = draft.onboardings.find((item) => item.applicationId === application.id);
  if (existing) return existing;
  const startDate = offer.startDate || addDaysToDateString(formatDateInput(), 7);
  const items = DEFAULT_ONBOARDING_ITEMS.map((label, index) => ({
    id: uid('obitem'),
    label,
    done: false,
    dueDate: addDaysToDateString(startDate, Math.min(index - 1, 6)),
  }));
  const record = {
    id: uid('ob'),
    applicationId: application.id,
    startDate,
    department: jobById(application.jobId)?.department || '',
    buddy: '',
    status: '待入职',
    notes: '',
    items,
    completedAt: null,
    createdAt: new Date().toISOString(),
  };
  draft.onboardings.unshift(record);
  addActivity('onboarding', `${candidateById(application.candidateId)?.name || '候选人'} 入职准备已创建，预计 ${startDate} 入职`, {
    candidateId: application.candidateId,
    jobId: application.jobId,
    applicationId: application.id,
    actor: actorName,
  });
  return record;
}

export function setOfferStatus(id, status) {
  const offer = offerById(id);
  if (!offer) return { ok: false };
  const app = applicationById(offer.applicationId);
  if (!app) return { ok: false };
  const candidate = candidateById(app.candidateId);
  const now = new Date().toISOString();
  commit((draft) => {
    const target = draft.offers.find((item) => item.id === id);
    if (!target) return;
    target.status = status;
    target.updatedAt = now;
    if (['已发出', '已接受', '已入职'].includes(status) && !target.approvedAt) target.approvedAt = now;
    const application = draft.applications.find((item) => item.id === offer.applicationId);
    if (status === '已接受' && application) {
      application.stage = 'onboarding';
      application.status = 'active';
      application.updatedAt = now;
      application.stageHistory.push({ stage: 'onboarding', at: now, note: 'Offer 已接受' });
      ensureOnboardingRecord(draft, application, target, state.settings.hrName);
    }
    if (status === '已入职' && application) {
      application.stage = 'hired';
      application.status = 'hired';
      application.hiredAt = now;
      application.updatedAt = now;
      application.stageHistory.push({ stage: 'hired', at: now, note: '已完成入职' });
      const onboarding = draft.onboardings.find((item) => item.applicationId === application.id);
      if (onboarding) {
        onboarding.status = '已完成';
        onboarding.completedAt = now;
        onboarding.items.forEach((item) => {
          item.done = true;
        });
      }
    }
    addActivity('offer', `${candidate?.name || '候选人'} Offer 状态更新为「${status}」`, {
      candidateId: app.candidateId,
      jobId: app.jobId,
      applicationId: app.id,
    });
  });
  return { ok: true };
}

/* ---------------- 入职 ---------------- */

export function createOnboarding(data) {
  const app = applicationById(data.applicationId);
  if (!app) return { ok: false, error: '请选择候选人流程' };
  if (getOnboardingForApplication(app.id)) return { ok: false, error: '该候选人已有入职跟进记录' };
  const candidate = candidateById(app.candidateId);
  const startDate = data.startDate || addDaysToDateString(formatDateInput(), 7);
  const record = {
    id: uid('ob'),
    applicationId: app.id,
    startDate,
    department: data.department || jobById(app.jobId)?.department || '',
    buddy: data.buddy || '',
    status: '待入职',
    notes: data.notes || '',
    items: DEFAULT_ONBOARDING_ITEMS.map((label, index) => ({
      id: uid('obitem'),
      label,
      done: false,
      dueDate: addDaysToDateString(startDate, Math.min(index - 1, 6)),
    })),
    completedAt: null,
    createdAt: new Date().toISOString(),
  };
  commit((draft) => {
    draft.onboardings.unshift(record);
    const application = draft.applications.find((item) => item.id === app.id);
    if (application && application.stage !== 'hired') {
      application.stage = 'onboarding';
      application.status = 'active';
      application.updatedAt = new Date().toISOString();
      application.stageHistory.push({ stage: 'onboarding', at: new Date().toISOString(), note: '创建入职跟进' });
    }
    addActivity('onboarding', `为 ${candidate?.name || '候选人'} 创建入职跟进，预计 ${startDate} 入职`, {
      candidateId: app.candidateId,
      jobId: app.jobId,
      applicationId: app.id,
    });
  });
  return { ok: true, record };
}

export function updateOnboarding(id, patch) {
  const record = onboardingById(id);
  if (!record) return { ok: false };
  commit((draft) => {
    const target = draft.onboardings.find((item) => item.id === id);
    if (target) Object.assign(target, patch);
  });
  return { ok: true };
}

export function toggleOnboardingItem(id, itemId) {
  const record = onboardingById(id);
  if (!record) return;
  commit((draft) => {
    const target = draft.onboardings.find((item) => item.id === id);
    if (!target) return;
    const item = target.items.find((entry) => entry.id === itemId);
    if (!item) return;
    item.done = !item.done;
    const allDone = target.items.every((entry) => entry.done);
    if (allDone) {
      target.status = '已完成';
      target.completedAt = target.completedAt || new Date().toISOString();
    } else if (target.startDate <= formatDateInput() && target.status !== '已完成') {
      target.status = '入职中';
    } else if (target.status !== '已完成') {
      target.status = '待入职';
    }
  });
}

export function completeOnboarding(id) {
  const record = onboardingById(id);
  if (!record) return;
  const app = applicationById(record.applicationId);
  const candidate = candidateById(app?.candidateId);
  const now = new Date().toISOString();
  commit((draft) => {
    const target = draft.onboardings.find((item) => item.id === id);
    if (!target) return;
    target.items.forEach((item) => {
      item.done = true;
    });
    target.status = '已完成';
    target.completedAt = now;
    const application = draft.applications.find((item) => item.id === record.applicationId);
    if (application) {
      application.stage = 'hired';
      application.status = 'hired';
      application.hiredAt = now;
      application.updatedAt = now;
      application.stageHistory.push({ stage: 'hired', at: now, note: '已完成入职' });
    }
    const offer = draft.offers.find((item) => item.applicationId === record.applicationId && item.status !== '已拒绝');
    if (offer) {
      offer.status = '已入职';
      offer.updatedAt = now;
    }
    addActivity('onboarding', `${candidate?.name || '候选人'} 已完成入职，进入试用期跟进`, {
      candidateId: app?.candidateId || '',
      jobId: app?.jobId || '',
      applicationId: record.applicationId,
    });
  });
}

/* ---------------- 待办 ---------------- */

export function createTask(data) {
  const task = {
    id: uid('task'),
    title: data.title || '未命名待办',
    note: data.note || '',
    dueDate: data.dueDate || formatDateInput(),
    time: data.time || '',
    priority: data.priority || '中',
    done: false,
    doneAt: null,
    linkedType: data.linkedType || '',
    linkedId: data.linkedId || '',
    createdAt: new Date().toISOString(),
  };
  commit((draft) => {
    draft.tasks.unshift(task);
  });
  return task;
}

export function updateTask(id, patch) {
  const task = taskById(id);
  if (!task) return;
  commit((draft) => {
    const target = draft.tasks.find((item) => item.id === id);
    if (target) Object.assign(target, patch);
  });
}

export function toggleTask(id) {
  const task = taskById(id);
  if (!task) return;
  commit((draft) => {
    const target = draft.tasks.find((item) => item.id === id);
    if (!target) return;
    target.done = !target.done;
    target.doneAt = target.done ? new Date().toISOString() : null;
  });
}

export function deleteTask(id) {
  commit((draft) => {
    draft.tasks = draft.tasks.filter((item) => item.id !== id);
  });
}

/* ---------------- 设置与数据管理 ---------------- */

export function updateSettings(patch) {
  commit((draft) => {
    draft.settings = { ...draft.settings, ...patch };
  });
}

export function clearAllData() {
  state = normalizeState(createEmptyState(state?.settings || {}));
  mirrorLocal();
  setStatus('saving');
  return saveNow();
}

export async function loadDemoData() {
  state = normalizeState(createSeedState());
  mirrorLocal();
  setStatus('saving');
  return saveNow();
}

export async function importState(raw) {
  if (!raw || !Array.isArray(raw.jobs) || !Array.isArray(raw.candidates)) {
    throw new Error('备份文件缺少必要的数据结构');
  }
  state = normalizeState(raw);
  state.meta.demo = Boolean(state.meta.demo);
  mirrorLocal();
  setStatus('saving');
  return saveNow();
}

export function buildExportPayload() {
  return {
    ...state,
    exportedAt: new Date().toISOString(),
    exportedBy: '拾才 · 私人招聘工作台',
  };
}

export async function refreshFromServer() {
  const data = await api('/api/state');
  if (data?.exists && data.state) {
    state = normalizeState(data.state);
    lastSavedAt = data.savedAt;
    offline = false;
    statusValue = 'saved';
    emitStatus();
    return state;
  }
  return null;
}

export async function listBackups() {
  const data = await api('/api/backups');
  return data?.backups || [];
}

export async function createManualBackup() {
  return api('/api/backups', { method: 'POST', body: '{}' });
}

export async function restoreBackup(name) {
  const data = await api(`/api/backups/${encodeURIComponent(name)}/restore`, {
    method: 'POST',
    body: '{}',
  });
  if (data?.state) {
    state = normalizeState(data.state);
    lastSavedAt = new Date().toISOString();
    mirrorLocal();
    offline = false;
    statusValue = 'saved';
    emitStatus();
  }
  return data;
}

/* 清理已离职 / 关闭职位的导航角标缓存不在此处处理，由 app 根据 state 计算。 */

export function candidateStage(candidateId) {
  const apps = getApplicationsForCandidate(candidateId);
  const active = apps.find((app) => app.status === 'active' && app.stage !== 'hired');
  return active?.stage || apps[0]?.stage || null;
}

export function applicationJobTitle(application) {
  return jobById(application?.jobId)?.title || '—';
}

export function applicationCandidateName(application) {
  return candidateById(application?.candidateId)?.name || '—';
}

export function stageHistoryFor(application) {
  return [...(application?.stageHistory || [])].sort((a, b) => new Date(a.at) - new Date(b.at));
}

export function allStageCountsForJob(jobId) {
  const apps = getApplicationsForJob(jobId);
  return Object.fromEntries(
    PIPELINE.map((stage) => [
      stage.key,
      apps.filter((app) => app.status !== 'rejected' && STAGE_INDEX[app.stage] >= STAGE_INDEX[stage.key]).length,
    ])
  );
}
