import { icon } from './icons.js';
import {
  openModal,
  openDrawer,
  closeAllOverlays,
  toast,
  formField,
  confirmDialog,
} from './ui.js';
import {
  getState,
  getOpenJobs,
  getActiveApplications,
  jobById,
  candidateById,
  applicationById,
  interviewById,
  offerById,
  taskById,
  createJob,
  updateJob,
  createCandidate,
  updateCandidate,
  addApplication,
  rejectApplication,
  createInterview,
  updateInterview,
  createOffer,
  updateOffer,
  createTask,
  updateTask,
  findInterviewConflict,
} from './store.js';
import {
  esc,
  formatDateInput,
  addDays,
  formatDateTimeInput,
  parseNumber,
  stageLabel,
  isEmail,
  isPhone,
} from './utils.js';
import {
  JOB_PRIORITIES,
  SOURCES,
  INTERVIEW_TYPES,
  OFFER_STATUSES,
  REJECT_REASONS,
  STAGE_LABELS,
  PIPELINE,
} from './data.js';

export function go(path) {
  if (location.hash === path) {
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    location.hash = path;
  }
}

export function notifyChanged() {
  document.dispatchEvent(new CustomEvent('shicai:refresh'));
}

function afterSave(message, options = {}) {
  closeAllOverlays();
  toast(message, { type: 'success' });
  if (options.navigate) {
    setTimeout(() => go(options.navigate), 30);
  } else {
    setTimeout(notifyChanged, 30);
  }
}

function setBusy(button, busy, label = '保存中…') {
  if (!button) return;
  if (busy) {
    button.dataset.originalLabel = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `${icon('refresh', 14)} ${label}`;
  } else {
    button.disabled = false;
    if (button.dataset.originalLabel) button.innerHTML = button.dataset.originalLabel;
  }
}

function splitList(value, pattern = /[,，\n]/) {
  return String(value || '')
    .split(pattern)
    .map((item) => item.trim())
    .filter(Boolean);
}

function parseForm(form) {
  return Object.fromEntries(new FormData(form).entries());
}

function formFooter(submitLabel = '保存', formId = 'modal-form', extra = '') {
  return `
    ${extra}
    <button class="btn btn-ghost" type="button" data-cancel-form>取消</button>
    <button class="btn btn-primary" type="submit" form="${formId}">${esc(submitLabel)}</button>
  `;
}

/* ---------------- 职位表单 ---------------- */

export function openJobForm(job = null) {
  const isEdit = Boolean(job);
  const value = job || {
    title: '',
    department: '',
    location: '上海 · 徐汇',
    workMode: '混合办公',
    employmentType: '全职',
    level: '',
    headcount: 1,
    priority: '中',
    status: '招聘中',
    owner: getState()?.settings.hrName || '',
    salaryMin: '',
    salaryMax: '',
    salaryMonths: 14,
    targetDate: formatDateInput(addDays(new Date(), 30)),
    tags: [],
    description: '',
    requirements: [],
  };
  openModal({
    title: isEdit ? '编辑职位' : '新建招聘职位',
    subtitle: isEdit ? '修改职位信息会同步到职位详情与招聘流程。' : '先定义清楚「要找谁」，后续的筛选与面试才有共同标尺。',
    eyebrow: isEdit ? 'EDIT REQUISITION' : 'NEW REQUISITION',
    size: 'lg',
    content: `
      <form id="job-form" class="form-stack" novalidate>
        <div class="form-grid">
          ${formField({ label: '职位名称', name: 'title', value: value.title, placeholder: '例如：高级前端工程师', required: true, span: 2 })}
          ${formField({ label: '所属部门', name: 'department', value: value.department, placeholder: '例如：产品研发部', required: true })}
          ${formField({ label: '工作地点', name: 'location', value: value.location, placeholder: '例如：上海 · 徐汇' })}
          ${formField({ label: '工作方式', name: 'workMode', type: 'select', value: value.workMode, options: ['坐班', '混合办公', '远程优先', '完全远程'] })}
          ${formField({ label: '雇佣类型', name: 'employmentType', type: 'select', value: value.employmentType, options: ['全职', '兼职', '实习', '合同制'] })}
          ${formField({ label: '职级', name: 'level', value: value.level, placeholder: '例如：P6 / 高级' })}
          ${formField({ label: '招聘人数', name: 'headcount', type: 'number', value: value.headcount, min: 1, max: 99, required: true })}
          ${formField({ label: '优先级', name: 'priority', type: 'select', value: value.priority, options: JOB_PRIORITIES })}
          ${formField({ label: '职位状态', name: 'status', type: 'select', value: value.status, options: ['招聘中', '暂停', '已关闭'] })}
          ${formField({ label: '招聘负责人', name: 'owner', value: value.owner, placeholder: '你的名字' })}
          ${formField({ label: '月薪下限（K）', name: 'salaryMin', type: 'number', value: value.salaryMin, min: 0, step: 1, placeholder: '30' })}
          ${formField({ label: '月薪上限（K）', name: 'salaryMax', type: 'number', value: value.salaryMax, min: 0, step: 1, placeholder: '45' })}
          ${formField({ label: '年薪月数', name: 'salaryMonths', type: 'number', value: value.salaryMonths, min: 12, max: 24 })}
          ${formField({ label: '期望到岗日期', name: 'targetDate', type: 'date', value: value.targetDate })}
          ${formField({ label: '职位标签', name: 'tags', value: (value.tags || []).join('、'), placeholder: '用逗号分隔，例如：React、AI 产品', span: 2, hint: '标签会显示在职位卡片与筛选器中。' })}
        </div>
        <div class="form-section">
          <div class="form-section-title">职位描述</div>
          <div class="form-grid">
            ${formField({
              label: '岗位职责',
              name: 'description',
              type: 'textarea',
              value: value.description,
              placeholder: '这个岗位负责什么？团队处在什么阶段？……',
              rows: 5,
              span: 2,
            })}
            ${formField({
              label: '任职要求',
              name: 'requirements',
              type: 'textarea',
              value: (value.requirements || []).join('\n'),
              placeholder: '每行一条要求，例如：\n5 年以上前端开发经验\n精通 React 与 TypeScript',
              rows: 6,
              span: 2,
              hint: '每行会自动变成一条要求。',
            })}
          </div>
        </div>
      </form>
    `,
    footer: formFooter(isEdit ? '保存修改' : '创建职位', 'job-form'),
    onMount(modal, layer) {
      const form = modal.querySelector('#job-form');
      modal.querySelector('[data-cancel-form]').addEventListener('click', () => layer.close());
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const submit = modal.querySelector('[type="submit"][form="job-form"]');
        const raw = parseForm(form);
        if (!raw.title.trim() || !raw.department.trim()) {
          toast('请填写职位名称和所属部门', { type: 'error' });
          return;
        }
        if (Number(raw.salaryMin) && Number(raw.salaryMax) && Number(raw.salaryMin) > Number(raw.salaryMax)) {
          toast('月薪下限不能高于上限', { type: 'error' });
          return;
        }
        setBusy(submit, true);
        const payload = {
          ...raw,
          headcount: parseNumber(raw.headcount, 1),
          salaryMin: parseNumber(raw.salaryMin, 0),
          salaryMax: parseNumber(raw.salaryMax, 0),
          salaryMonths: parseNumber(raw.salaryMonths, 13),
          tags: splitList(raw.tags, /[,，、]/),
          requirements: splitList(raw.requirements, /\n/),
        };
        try {
          if (isEdit) {
            updateJob(job.id, payload);
            afterSave('职位信息已更新');
          } else {
            const created = createJob(payload);
            afterSave('职位已创建，可以开始添加候选人了', { navigate: `#/jobs?id=${created.id}` });
          }
        } catch (err) {
          setBusy(submit, false);
          toast(err.message || '保存失败', { type: 'error' });
        }
      });
    },
  });
}

/* ---------------- 候选人表单 ---------------- */

export function openCandidateForm(candidate = null, options = {}) {
  const isEdit = Boolean(candidate);
  const value = candidate || {
    name: '',
    gender: '',
    phone: '',
    email: '',
    city: '上海',
    currentCompany: '',
    currentTitle: '',
    years: '',
    expectedSalary: '',
    noticePeriod: '30 天',
    source: 'BOSS直聘',
    tags: [],
    skills: [],
    summary: '',
    education: { school: '', degree: '本科', major: '', year: '' },
    cstarred: false,
  };
  const openJobs = getOpenJobs();
  openModal({
    title: isEdit ? '编辑候选人资料' : '添加候选人',
    subtitle: isEdit ? '保持信息准确，会让后续沟通与交接更轻松。' : '录入基本信息，也可以先把简历放进人才库。',
    eyebrow: isEdit ? 'EDIT PROFILE' : 'NEW TALENT',
    size: 'lg',
    content: `
      <form id="candidate-form" class="form-stack" novalidate>
        <div class="form-grid">
          ${formField({ label: '姓名', name: 'name', value: value.name, placeholder: '候选人姓名', required: true })}
          ${formField({ label: '性别', name: 'gender', type: 'select', value: value.gender || '', options: ['女', '男', '其他 / 不便透露'] })}
          ${formField({ label: '手机号', name: 'phone', value: value.phone, placeholder: '138 0000 0000' })}
          ${formField({ label: '邮箱', name: 'email', type: 'email', value: value.email, placeholder: 'name@example.com' })}
          ${formField({ label: '当前公司', name: 'currentCompany', value: value.currentCompany, placeholder: '例如：字节跳动' })}
          ${formField({ label: '当前职位', name: 'currentTitle', value: value.currentTitle, placeholder: '例如：高级前端工程师' })}
          ${formField({ label: '工作年限', name: 'years', type: 'number', value: value.years, min: 0, max: 60, placeholder: '5' })}
          ${formField({ label: '所在城市', name: 'city', value: value.city, placeholder: '上海' })}
          ${formField({ label: '期望薪资', name: 'expectedSalary', value: value.expectedSalary, placeholder: '例如：35-42K' })}
          ${formField({ label: '到岗周期', name: 'noticePeriod', value: value.noticePeriod, placeholder: '例如：30 天 / 已离职' })}
          ${formField({ label: '候选人来源', name: 'source', type: 'select', value: value.source, options: SOURCES })}
          ${formField({ label: '标签', name: 'tags', value: (value.tags || []).join('、'), placeholder: '用逗号分隔，例如：大厂背景、可快速到岗' })}
          ${formField({ label: '技能', name: 'skills', value: (value.skills || []).join('、'), placeholder: '用逗号分隔，例如：React、TypeScript', span: 2 })}
        </div>

        <div class="form-section">
          <div class="form-section-title">教育背景</div>
          <div class="form-grid">
            ${formField({ label: '学校', name: 'school', value: value.education?.school || '' })}
            ${formField({ label: '学历', name: 'degree', type: 'select', value: value.education?.degree || '本科', options: ['大专', '本科', '硕士', '博士', '其他'] })}
            ${formField({ label: '专业', name: 'major', value: value.education?.major || '' })}
            ${formField({ label: '毕业年份', name: 'gradYear', type: 'number', value: value.education?.year || '', min: 1980, max: 2035, placeholder: '2021' })}
          </div>
        </div>

        <div class="form-section">
          <div class="form-section-title">备注与判断</div>
          ${formField({
            label: '候选人摘要',
            name: 'summary',
            type: 'textarea',
            value: value.summary,
            rows: 4,
            placeholder: '一句话记住这个人：核心优势、求职动机、需要留意的风险……',
          })}
        </div>

        ${
          !isEdit
            ? `<div class="form-section">
                <div class="form-section-title">同步加入招聘流程（可选）</div>
                <div class="form-grid">
                  ${formField({
                    label: '意向职位',
                    name: 'jobId',
                    type: 'select',
                    value: options.jobId || '',
                    options: openJobs.map((job) => ({ value: job.id, label: `${job.title} · ${job.department}` })),
                    hint: '不选择则先进入人才库，之后再加入具体职位。',
                  })}
                  ${formField({
                    label: '初始阶段',
                    name: 'stage',
                    type: 'select',
                    value: options.stage || 'screening',
                    options: PIPELINE.slice(0, 6).map((stage) => ({ value: stage.key, label: stage.label })),
                  })}
                </div>
              </div>`
            : ''
        }
      </form>
    `,
    footer: formFooter(isEdit ? '保存资料' : '添加候选人', 'candidate-form'),
    onMount(modal, layer) {
      const form = modal.querySelector('#candidate-form');
      modal.querySelector('[data-cancel-form]').addEventListener('click', () => layer.close());
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const submit = modal.querySelector('[type="submit"][form="candidate-form"]');
        const raw = parseForm(form);
        if (!raw.name.trim()) {
          toast('请填写候选人姓名', { type: 'error' });
          return;
        }
        if (raw.phone && !isPhone(raw.phone)) {
          toast('手机号格式看起来不正确', { type: 'error' });
          return;
        }
        if (raw.email && !isEmail(raw.email)) {
          toast('邮箱格式看起来不正确', { type: 'error' });
          return;
        }
        const state = getState();
        const duplicate = state.candidates.find(
          (person) =>
            person.id !== candidate?.id &&
            ((raw.phone && person.phone && person.phone.replace(/\s/g, '') === raw.phone.replace(/\s/g, '')) ||
              (raw.email && person.email && person.email.toLowerCase() === raw.email.toLowerCase()))
        );
        if (duplicate) {
          toast(`已有相似候选人「${duplicate.name}」，请检查手机号或邮箱`, { type: 'error' });
          return;
        }
        setBusy(submit, true);
        const payload = {
          name: raw.name.trim(),
          gender: raw.gender,
          phone: raw.phone.trim(),
          email: raw.email.trim(),
          city: raw.city.trim(),
          currentCompany: raw.currentCompany.trim(),
          currentTitle: raw.currentTitle.trim(),
          years: parseNumber(raw.years, 0),
          expectedSalary: raw.expectedSalary.trim(),
          noticePeriod: raw.noticePeriod.trim(),
          source: raw.source,
          tags: splitList(raw.tags, /[,，、]/),
          skills: splitList(raw.skills, /[,，、]/),
          summary: raw.summary.trim(),
          education: {
            school: raw.school.trim(),
            degree: raw.degree,
            major: raw.major.trim(),
            year: raw.gradYear ? Number(raw.gradYear) : '',
          },
        };
        try {
          if (isEdit) {
            updateCandidate(candidate.id, payload);
            afterSave('候选人资料已更新');
          } else {
            const result = createCandidate({
              ...payload,
              jobId: raw.jobId || '',
              stage: raw.stage || 'screening',
            });
            afterSave('候选人已添加', { navigate: `#/candidates?id=${result.candidate.id}` });
          }
        } catch (err) {
          setBusy(submit, false);
          toast(err.message || '保存失败', { type: 'error' });
        }
      });
    },
  });
}

/* ---------------- 安排面试 ---------------- */

function defaultRoundForStage(stage) {
  return (
    {
      screening: '电话初筛',
      phone: '电话初筛',
      first: '一面',
      second: '二面',
      final: '终面',
      offer: 'HR 面',
      onboarding: 'HR 面',
      hired: 'HR 面',
    }[stage] || '一面'
  );
}

export function openInterviewForm(options = {}) {
  const isEdit = Boolean(options.interview);
  const interview = options.interview || null;
  const applications = getActiveApplications();
  const selectedApp = interview ? applicationById(interview.applicationId) : applicationById(options.applicationId);
  const defaultInterviewDate = addDays(new Date(), 1);
  const initialDate = interview
    ? interview.scheduledAt
    : options.dateTime ||
      `${defaultInterviewDate.getFullYear()}-${String(defaultInterviewDate.getMonth() + 1).padStart(2, '0')}-${String(
        defaultInterviewDate.getDate()
      ).padStart(2, '0')}T10:30`;
  const appOptions = applications
    .map((app) => {
      const candidate = candidateById(app.candidateId);
      const job = jobById(app.jobId);
      return { app, candidate, job };
    })
    .filter((item) => item.candidate && item.job)
    .sort((a, b) => {
      const order = { final: 0, second: 1, first: 2, phone: 3, screening: 4, offer: 5, onboarding: 6 };
      return (order[a.app.stage] ?? 9) - (order[b.app.stage] ?? 9);
    });
  if (!appOptions.length) {
    toast('还没有进行中的候选人流程，请先把候选人加入职位', { type: 'info' });
    return;
  }
  openModal({
    title: isEdit ? '调整面试安排' : '安排一场面试',
    subtitle: isEdit ? '调整时间后会重新检查面试官时间冲突。' : '把时间、面试官和需要关注的问题一次对齐。',
    eyebrow: 'INTERVIEW',
    size: 'lg',
    content: `
      <form id="interview-form" class="form-stack" novalidate>
        <div class="form-grid">
          ${formField({
            label: '候选人 / 职位',
            name: 'applicationId',
            type: 'select',
            value: selectedApp?.id || '',
            required: true,
            options: appOptions.map(({ app, candidate, job }) => ({
              value: app.id,
              label: `${candidate.name} · ${job.title}（${stageLabel(app.stage)}）`,
            })),
            span: 2,
          })}
          ${formField({
            label: '面试轮次',
            name: 'round',
            type: 'select',
            value: interview?.round || defaultRoundForStage(selectedApp?.stage),
            options: ['电话初筛', '一面', '二面', '终面', 'HR 面', '加面'],
          })}
          ${formField({
            label: '面试形式',
            name: 'type',
            type: 'select',
            value: interview?.type || '视频面试',
            options: INTERVIEW_TYPES,
          })}
          ${formField({
            label: '日期',
            name: 'date',
            type: 'date',
            value: initialDate.slice(0, 10),
            required: true,
          })}
          ${formField({
            label: '开始时间',
            name: 'time',
            type: 'time',
            value: initialDate.slice(11, 16),
            required: true,
          })}
          ${formField({
            label: '时长',
            name: 'duration',
            type: 'select',
            value: String(interview?.duration || getState()?.settings.defaultDuration || 45),
            options: [
              { value: '15', label: '15 分钟' },
              { value: '20', label: '20 分钟' },
              { value: '30', label: '30 分钟' },
              { value: '45', label: '45 分钟' },
              { value: '60', label: '60 分钟' },
              { value: '90', label: '90 分钟' },
            ],
          })}
          ${formField({
            label: '面试官',
            name: 'interviewer',
            value: interview?.interviewer || getState()?.settings.hrName || '',
            placeholder: '多人用 / 分隔，例如：王戈 / 林小满',
            required: true,
          })}
          ${formField({
            label: '地点 / 会议工具',
            name: 'location',
            value: interview?.location || '腾讯会议',
            placeholder: '办公室会议室，或腾讯会议 / 飞书',
          })}
          ${formField({
            label: '会议链接',
            name: 'meetingUrl',
            type: 'url',
            value: interview?.meetingUrl || '',
            placeholder: 'https://……',
          })}
          ${formField({
            label: '面试备注',
            name: 'notes',
            type: 'textarea',
            value: interview?.notes || '',
            rows: 3,
            span: 2,
            placeholder: '希望在面试中重点确认的问题、给面试官的提醒……',
          })}
        </div>
        <div class="inline-note">${icon('info', 13)} 创建后会把面试加入日程。若面试官在重叠时段已有面试，系统会阻止保存。</div>
      </form>
    `,
    footer: formFooter(isEdit ? '保存调整' : '确认安排', 'interview-form'),
    onMount(modal, layer) {
      const form = modal.querySelector('#interview-form');
      modal.querySelector('[data-cancel-form]').addEventListener('click', () => layer.close());
      const appSelect = form.querySelector('[name="applicationId"]');
      const roundSelect = form.querySelector('[name="round"]');
      appSelect?.addEventListener('change', () => {
        if (!isEdit) {
          const app = applicationById(appSelect.value);
          roundSelect.value = defaultRoundForStage(app?.stage);
        }
      });
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const raw = parseForm(form);
        const submit = modal.querySelector('[type="submit"][form="interview-form"]');
        if (!raw.applicationId || !raw.date || !raw.time || !raw.interviewer.trim()) {
          toast('请补全候选人、时间和面试官', { type: 'error' });
          return;
        }
        const scheduledAt = new Date(`${raw.date}T${raw.time}:00`);
        if (Number.isNaN(scheduledAt.getTime())) {
          toast('面试时间格式不正确', { type: 'error' });
          return;
        }
        const conflict = findInterviewConflict(
          raw.interviewer,
          scheduledAt.toISOString(),
          Number(raw.duration),
          interview?.id
        );
        if (conflict) {
          toast(`${conflict.person} 在 ${new Date(conflict.interview.scheduledAt).toLocaleString('zh-CN')} 已有面试`, {
            type: 'error',
          });
          return;
        }
        setBusy(submit, true);
        const payload = {
          applicationId: raw.applicationId,
          round: raw.round,
          type: raw.type,
          scheduledAt: scheduledAt.toISOString(),
          duration: Number(raw.duration),
          interviewer: raw.interviewer.trim(),
          location: raw.location.trim(),
          meetingUrl: raw.meetingUrl.trim(),
          notes: raw.notes.trim(),
        };
        try {
          if (isEdit) {
            const result = updateInterview(interview.id, payload);
            if (!result.ok) throw new Error(result.error || '保存失败');
            afterSave('面试安排已更新');
          } else {
            const result = createInterview(payload);
            if (!result.ok) throw new Error(result.error || '创建失败');
            afterSave('面试已安排', { navigate: '#/interviews' });
          }
        } catch (err) {
          setBusy(submit, false);
          toast(err.message || '保存失败', { type: 'error' });
        }
      });
    },
  });
}

/* ---------------- Offer 表单 ---------------- */

export function openOfferForm(options = {}) {
  const isEdit = Boolean(options.offer);
  const offer = options.offer || null;
  const applications = getActiveApplications();
  const selected = offer ? applicationById(offer.applicationId) : applicationById(options.applicationId);
  const appOptions = applications
    .map((app) => ({ app, candidate: candidateById(app.candidateId), job: jobById(app.jobId) }))
    .filter((item) => item.candidate && item.job)
    .sort((a, b) => {
      const order = { offer: 0, final: 1, onboarding: 2, second: 3, first: 4, phone: 5, screening: 6 };
      return (order[a.app.stage] ?? 9) - (order[b.app.stage] ?? 9);
    });
  if (!isEdit && !appOptions.length) {
    toast('还没有进行中的候选人流程', { type: 'info' });
    return;
  }
  const initialStart = formatDateInput(addDays(new Date(), 14));
  const initialExpire = formatDateInput(addDays(new Date(), 7));
  openModal({
    title: isEdit ? '编辑 Offer 方案' : '新建 Offer',
    subtitle: '薪酬、入职时间与有效期需要一次说清楚，减少来回沟通。',
    eyebrow: 'OFFER',
    size: 'lg',
    content: `
      <form id="offer-form" class="form-stack" novalidate>
        <div class="form-grid">
          ${formField({
            label: '候选人 / 职位',
            name: 'applicationId',
            type: 'select',
            value: selected?.id || '',
            required: true,
            options: appOptions.map(({ app, candidate, job }) => ({
              value: app.id,
              label: `${candidate.name} · ${job.title}（${stageLabel(app.stage)}）`,
            })),
            span: 2,
            disabled: isEdit,
          })}
          ${formField({ label: '月薪（元）', name: 'baseSalary', type: 'number', value: offer?.baseSalary || '', placeholder: '42000', required: true, min: 0, step: 500 })}
          ${formField({ label: '年薪月数', name: 'months', type: 'number', value: offer?.months || 14, min: 12, max: 24 })}
          ${formField({ label: '签字费 / 年终奖（元）', name: 'bonus', type: 'number', value: offer?.bonus || '', placeholder: '可选', min: 0, step: 1000 })}
          ${formField({ label: '股权 / 其他', name: 'equity', value: offer?.equity || '', placeholder: '例如：30 万 / 4 年' })}
          ${formField({ label: '预计入职日期', name: 'startDate', type: 'date', value: offer?.startDate || initialStart, required: true })}
          ${formField({ label: 'Offer 有效期至', name: 'expiresAt', type: 'date', value: offer?.expiresAt || initialExpire, required: true })}
          ${formField({ label: '审批人', name: 'approver', value: offer?.approver || '', placeholder: '例如：徐澄' })}
          ${formField({
            label: '初始状态',
            name: 'status',
            type: 'select',
            value: offer?.status || '草稿',
            options: isEdit ? OFFER_STATUSES : ['草稿', '审批中', '已发出'],
            disabled: isEdit,
          })}
          ${formField({
            label: '备注',
            name: 'notes',
            type: 'textarea',
            value: offer?.notes || '',
            rows: 3,
            span: 2,
            placeholder: '试用期、签字费发放方式、需要和候选人提前说明的事项……',
          })}
        </div>
        <div class="info-banner">
          ${icon('info', 14)}
          <div>年现金收入约 <strong id="offer-total-preview">—</strong>（月薪 × 月数 + 签字费 / 奖金），不含股权。创建 Offer 后，候选人流程会自动推进到 Offer 阶段。</div>
        </div>
      </form>
    `,
    footer: formFooter(isEdit ? '保存 Offer' : '创建 Offer', 'offer-form'),
    onMount(modal, layer) {
      const form = modal.querySelector('#offer-form');
      const base = form.querySelector('[name="baseSalary"]');
      const months = form.querySelector('[name="months"]');
      const bonus = form.querySelector('[name="bonus"]');
      const preview = form.querySelector('#offer-total-preview');
      const updatePreview = () => {
        const total = (Number(base.value) || 0) * (Number(months.value) || 0) + (Number(bonus.value) || 0);
        preview.textContent = total ? `¥${total.toLocaleString('zh-CN')}` : '—';
      };
      [base, months, bonus].forEach((el) => el?.addEventListener('input', updatePreview));
      updatePreview();
      modal.querySelector('[data-cancel-form]').addEventListener('click', () => layer.close());
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const raw = parseForm(form);
        const submit = modal.querySelector('[type="submit"][form="offer-form"]');
        if (!raw.applicationId || !raw.baseSalary || !raw.startDate || !raw.expiresAt) {
          toast('请补全候选人、月薪与日期', { type: 'error' });
          return;
        }
        if (new Date(raw.expiresAt) < new Date(raw.startDate)) {
          toast('Offer 有效期不能早于入职日期', { type: 'error' });
          return;
        }
        setBusy(submit, true);
        const payload = {
          applicationId: isEdit ? offer.applicationId : raw.applicationId,
          baseSalary: parseNumber(raw.baseSalary),
          months: parseNumber(raw.months, 14),
          bonus: parseNumber(raw.bonus, 0),
          equity: raw.equity.trim(),
          startDate: raw.startDate,
          expiresAt: raw.expiresAt,
          approver: raw.approver.trim(),
          status: raw.status,
          notes: raw.notes.trim(),
        };
        try {
          if (isEdit) {
            updateOffer(offer.id, payload);
            afterSave('Offer 方案已更新');
          } else {
            const result = createOffer(payload);
            if (!result.ok) throw new Error(result.error || '创建失败');
            afterSave('Offer 已创建', { navigate: '#/offers' });
          }
        } catch (err) {
          setBusy(submit, false);
          toast(err.message || '保存失败', { type: 'error' });
        }
      });
    },
  });
}

/* ---------------- 待办 ---------------- */

export function openTaskForm(task = null, options = {}) {
  const isEdit = Boolean(task);
  const value = task || {
    title: '',
    dueDate: options.dueDate || formatDateInput(),
    time: '',
    priority: '中',
    note: '',
    linkedType: options.linkedType || '',
    linkedId: options.linkedId || '',
  };
  const linkedLabel = options.linkedLabel || '';
  openModal({
    title: isEdit ? '编辑待办' : '记录一项待办',
    subtitle: '把下一步写下来，就不用一直记在脑子里。',
    eyebrow: 'TO-DO',
    size: 'sm',
    content: `
      <form id="task-form" class="form-stack" novalidate>
        ${formField({ label: '待办内容', name: 'title', value: value.title, placeholder: '例如：跟进候选人的 Offer 意向', required: true, span: 2 })}
        <div class="form-grid">
          ${formField({ label: '日期', name: 'dueDate', type: 'date', value: value.dueDate, required: true })}
          ${formField({ label: '时间（可选）', name: 'time', type: 'time', value: value.time || '' })}
          ${formField({ label: '优先级', name: 'priority', type: 'select', value: value.priority, options: ['高', '中', '低'], span: 2 })}
          ${formField({ label: '备注', name: 'note', type: 'textarea', value: value.note || '', rows: 3, span: 2, placeholder: '补充一点背景，未来的你会感谢现在的你。' })}
        </div>
        ${
          value.linkedType
            ? `<div class="inline-note">${icon('link', 13)} 关联：${esc(linkedLabel || value.linkedType)}</div>`
            : ''
        }
        <input type="hidden" name="linkedType" value="${esc(value.linkedType || '')}" />
        <input type="hidden" name="linkedId" value="${esc(value.linkedId || '')}" />
      </form>
    `,
    footer: formFooter(isEdit ? '保存待办' : '添加待办', 'task-form'),
    onMount(modal, layer) {
      const form = modal.querySelector('#task-form');
      modal.querySelector('[data-cancel-form]').addEventListener('click', () => layer.close());
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const raw = parseForm(form);
        const submit = modal.querySelector('[type="submit"][form="task-form"]');
        if (!raw.title.trim()) {
          toast('请填写待办内容', { type: 'error' });
          return;
        }
        setBusy(submit, true);
        try {
          if (isEdit) {
            updateTask(task.id, raw);
            afterSave('待办已更新');
          } else {
            createTask(raw);
            afterSave('待办已添加');
          }
        } catch (err) {
          setBusy(submit, false);
          toast(err.message || '保存失败', { type: 'error' });
        }
      });
    },
  });
}

/* ---------------- 加入职位 / 淘汰 ---------------- */

export function openAddToJob(candidateId) {
  const candidate = candidateById(candidateId);
  if (!candidate) return;
  const activeJobIds = new Set(
    getState()
      .applications.filter((app) => app.candidateId === candidateId && app.status === 'active')
      .map((app) => app.jobId)
  );
  const jobs = getOpenJobs();
  const available = jobs.filter((job) => !activeJobIds.has(job.id));
  if (!available.length) {
    toast('当前没有可加入的其他在招职位', { type: 'info' });
    return;
  }
  openModal({
    title: '加入招聘流程',
    subtitle: `${candidate.name} 可以被同时考虑于多个职位。`,
    eyebrow: 'ADD TO PIPELINE',
    size: 'sm',
    content: `
      <form id="add-job-form" class="form-stack">
        ${formField({
          label: '选择职位',
          name: 'jobId',
          type: 'select',
          required: true,
          options: available.map((job) => ({ value: job.id, label: `${job.title} · ${job.department}` })),
        })}
        ${formField({
          label: '初始阶段',
          name: 'stage',
          type: 'select',
          value: 'screening',
          options: PIPELINE.slice(0, 6).map((stage) => ({ value: stage.key, label: stage.label })),
        })}
        <div class="inline-note">${icon('info', 13)} 已加入的职位不会重复显示。加入后可在招聘流程看板中拖动推进。</div>
      </form>
    `,
    footer: formFooter('加入流程', 'add-job-form'),
    onMount(modal, layer) {
      const form = modal.querySelector('#add-job-form');
      modal.querySelector('[data-cancel-form]').addEventListener('click', () => layer.close());
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        const raw = parseForm(form);
        const submit = modal.querySelector('[type="submit"][form="add-job-form"]');
        setBusy(submit, true);
        const result = addApplication({ candidateId, jobId: raw.jobId, stage: raw.stage, source: candidate.source });
        if (!result.ok) {
          setBusy(submit, false);
          toast(result.error, { type: 'error' });
          return;
        }
        afterSave('已加入招聘流程');
      });
    },
  });
}

export function openRejectForm(applicationId) {
  const app = applicationById(applicationId);
  if (!app) return;
  const candidate = candidateById(app.candidateId);
  const job = jobById(app.jobId);
  openModal({
    title: '结束这段流程',
    subtitle: `${candidate?.name || '候选人'} · ${job?.title || ''}`,
    eyebrow: 'CLOSE APPLICATION',
    size: 'sm',
    content: `
      <form id="reject-form" class="form-stack">
        ${formField({
          label: '淘汰原因',
          name: 'reason',
          type: 'select',
          value: '经验不匹配',
          options: REJECT_REASONS,
          required: true,
        })}
        ${formField({
          label: '补充说明',
          name: 'note',
          type: 'textarea',
          rows: 3,
          placeholder: '记录判断依据，方便将来复盘或重新激活。',
        })}
        <div class="inline-note">${icon('info', 13)} 候选人不会被删除，会保留在人才库与历史记录中，随时可以恢复流程。</div>
      </form>
    `,
    footer: formFooter('确认结束流程', 'reject-form'),
    onMount(modal, layer) {
      const form = modal.querySelector('#reject-form');
      modal.querySelector('[data-cancel-form]').addEventListener('click', () => layer.close());
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const raw = parseForm(form);
        const submit = modal.querySelector('[type="submit"][form="reject-form"]');
        setBusy(submit, true);
        rejectApplication(applicationId, raw.reason, raw.note.trim());
        afterSave('流程已结束，候选人保留在人才库');
      });
    },
  });
}

/* ---------------- 快捷新建菜单用的小工具 ---------------- */

export function openQuickTask() {
  openTaskForm();
}

export function offerStatusActions(status) {
  const transitions = {
    草稿: [{ label: '提交审批', next: '审批中', tone: 'btn-primary' }],
    审批中: [
      { label: '标记审批通过', next: '已发出', tone: 'btn-primary' },
      { label: '退回草稿', next: '草稿', tone: 'btn-secondary' },
    ],
    已发出: [
      { label: '标记已接受', next: '已接受', tone: 'btn-primary' },
      { label: '标记已拒绝', next: '已拒绝', tone: 'btn-secondary' },
    ],
    已接受: [{ label: '确认已入职', next: '已入职', tone: 'btn-primary' }],
  };
  return transitions[status] || [];
}
