<template>
  <div class="register-root">
    <!-- Nav -->
    <nav class="reg-nav">
      <NuxtLink to="/" class="reg-logo">
        <div class="logo-icon">
          <svg width="18" height="18" fill="none" stroke="white" stroke-width="2" viewBox="0 0 24 24"><path d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0"/></svg>
        </div>
        <span class="logo-name">产品经理 <span>AI 工作台</span></span>
      </NuxtLink>
      <p class="reg-nav-hint">已有账户？<NuxtLink to="/login" class="form-link">直接登录</NuxtLink></p>
    </nav>

    <div class="register-body">
      <div class="register-wrap">
        <!-- Invite mode: validating -->
        <div v-if="inviteMode && !inviteCheck.checked" class="form-card text-center">
          <p class="form-card-sub" style="margin: 32px 0;">正在校验邀请链接…</p>
        </div>

        <!-- Invite invalid: short-circuit the whole flow -->
        <div v-else-if="inviteMode && !inviteCheck.valid" class="form-card text-center">
          <h2 class="form-card-title" style="color:var(--danger);">邀请链接已失效</h2>
          <p class="form-card-sub">{{ inviteCheck.message || '该链接可能已被使用、过期或被撤销，请联系邀请人重新生成。' }}</p>
          <NuxtLink to="/" class="submit-btn" style="display:block;text-align:center;margin-top:20px;">返回首页</NuxtLink>
        </div>

        <!-- Steps (hidden in invite mode) -->
        <div v-else-if="!inviteMode" class="steps-row">
          <template v-for="(s, i) in steps" :key="s.label">
            <div class="step-item">
              <div class="step-circle" :class="stepClass(i + 1)">
                <svg v-if="step > i + 1" width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>
                <span v-else>{{ i + 1 }}</span>
              </div>
              <span class="step-label" :class="step === i + 1 ? 'step-label-active' : step > i + 1 ? 'step-label-done' : ''">{{ s.label }}</span>
            </div>
            <div v-if="i < steps.length - 1" class="step-line" :class="{ done: step > i + 1 }"></div>
          </template>
        </div>

        <!-- Step 1 -->
        <Transition v-if="!inviteMode || (inviteCheck.checked && inviteCheck.valid)" name="step-fade" mode="out-in">
          <div v-if="step === 1" key="1" class="form-card">
            <h2 class="form-card-title">{{ inviteMode ? '加入团队工作台' : '创建工作台账户' }}</h2>
            <p class="form-card-sub">
              <template v-if="inviteMode && inviteCheck.valid">
                您正在加入 <strong style="color:var(--primary-600);">{{ inviteCheck.ownerName }}</strong> 的团队工作台
              </template>
              <template v-else>注册后即可使用需求文档、需求池与原型协作能力</template>
            </p>

            <div v-if="ssoErrorMsg" class="sso-error">{{ ssoErrorMsg }}</div>

            <template v-if="inviteMode">
              <a :href="ssoStartUrl" class="sso-btn">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
                <span>使用 小西通行证 加入</span>
              </a>
              <div class="reg-divider">
                <span class="reg-divider-line"></span>
                <span class="reg-divider-text">或使用邮箱密码注册</span>
                <span class="reg-divider-line"></span>
              </div>
            </template>

            <div class="field-row">
              <div class="field">
                <label class="field-label">姓名</label>
                <input v-model="s1.name" type="text" placeholder="张三" class="field-input" />
              </div>
              <div v-if="!inviteMode" class="field">
                <label class="field-label">职位</label>
                <input v-model="s1.title" type="text" placeholder="产品经理" class="field-input" />
              </div>
            </div>
            <div class="field">
              <label class="field-label">登录账号（邮箱）</label>
              <input v-model="s1.email" type="email" placeholder="zhangsan@company.com" class="field-input" />
            </div>
            <div class="field">
              <label class="field-label">密码</label>
              <input v-model="s1.password" type="password" placeholder="至少 8 位，包含字母和数字" class="field-input" @input="calcPwdStrength" />
              <div class="pwd-strength-bar">
                <div v-for="n in 4" :key="n" class="pwd-bar-seg" :class="pwdStrength >= n ? pwdStrengthColor : ''"></div>
              </div>
              <span class="pwd-strength-label" :class="pwdStrengthTextColor">{{ pwdStrengthLabel }}</span>
            </div>
            <div style="display:flex;align-items:flex-start;gap:8px;margin-top:4px;">
              <input v-model="s1.agree" type="checkbox" id="agree" class="field-checkbox" />
              <label for="agree" style="font-size:13px;color:var(--gray-600);line-height:1.5;">
                我同意 <a href="#" class="form-link">服务条款</a> 和 <a href="#" class="form-link">隐私政策</a>，并接受产品相关邮件通知。
              </label>
            </div>
            <ul v-if="!inviteMode" class="pm-features">
              <li>需求文档与 PRD 协作</li>
              <li>需求池收集与排期</li>
              <li>竞品分析与原型预览（陆续开放）</li>
            </ul>
            <button
              v-if="inviteMode"
              class="submit-btn"
              style="margin-top:20px;"
              :disabled="registering"
              @click="submitRegister"
            >完成注册 →</button>
            <button v-else class="submit-btn" @click="goStep(2)" style="margin-top:20px;">继续 →</button>
          </div>

          <!-- Step 2 -->
          <div v-else-if="step === 2" key="2" class="form-card">
            <h2 class="form-card-title">您的产品工作场景</h2>
            <p class="form-card-sub">便于我们了解团队规模与主要使用场景（选填信息仅用于产品优化）</p>

            <div class="field">
              <label class="field-label">公司名称</label>
              <input v-model="s2.company" type="text" placeholder="XX 科技有限公司" class="field-input" />
            </div>
            <div class="field">
              <label class="field-label">团队规模</label>
              <select v-model="s2.size" class="field-input">
                <option value="">请选择</option>
                <option>1 - 10 人</option>
                <option>11 - 50 人</option>
                <option>51 - 200 人</option>
                <option>200+ 人</option>
              </select>
            </div>
            <div class="field">
              <label class="field-label">您的主要角色是？</label>
              <div class="role-grid">
                <label v-for="role in roles" :key="role" class="role-option" :class="{ selected: s2.role === role }">
                  <input type="radio" :value="role" v-model="s2.role" style="display:none;" />
                  {{ role }}
                </label>
              </div>
            </div>
            <div style="display:flex;gap:12px;margin-top:8px;">
              <button class="btn-back" @click="goStep(1)">← 返回</button>
              <button class="submit-btn" style="flex:1;" :disabled="registering" @click="submitRegister">完成注册 →</button>
            </div>
          </div>

          <!-- Step 3 -->
          <div v-else-if="step === 3" key="3" class="form-card text-center">
            <div class="success-icon">
              <svg width="40" height="40" fill="none" stroke="white" stroke-width="2.5" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>
            </div>
            <h2 class="form-card-title" style="margin-top:20px;">账户创建成功！</h2>
            <p class="form-card-sub">欢迎注册产品经理 AI 工作台，你的专属工作空间已就绪。</p>
            <div class="next-steps">
              <h3 class="next-steps-title">推荐接下来的操作：</h3>
              <ul class="next-steps-list">
                <li v-for="(ns, i) in nextSteps" :key="ns">
                  <span class="ns-num">{{ i + 1 }}</span>
                  {{ ns }}
                </li>
              </ul>
            </div>
            <a :href="consoleEntryUrl" class="submit-btn" style="display:block;text-align:center;margin-top:24px;">进入工作台 →</a>
          </div>
        </Transition>

        <!-- Trust signals -->
        <div class="trust-row">
          <div v-for="t in trustSignals" :key="t.text" class="trust-item">
            <span v-html="t.icon" style="color:var(--accent-500);"></span>
            {{ t.text }}
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
definePageMeta({ layout: 'empty' })
useHead({ title: '免费注册 — 产品经理 AI 工作台' })

const { post, get } = usePmApi()
const auth = usePmAuth()
const route = useRoute()
const registering = ref(false)
const consoleEntryUrl = ref('/login')
const step = ref(1)

const inviteToken = computed(() => String(route.query.invite || '').trim())
const inviteMode = computed(() => !!inviteToken.value)
const inviteCheck = reactive<{ checked: boolean, valid: boolean, ownerName: string, message: string }>({
  checked: false,
  valid: false,
  ownerName: '',
  message: '',
})
const ssoStartUrl = computed(() => `/api/sso/start?invite=${encodeURIComponent(inviteToken.value)}`)

const SSO_ERROR_LABELS: Record<string, string> = {
  state: 'SSO 会话已过期，请重新点击「使用 小西通行证 加入」',
  verify: 'SSO 身份校验失败',
  exchange: '兑换工作台登录态失败',
  config: 'SSO 尚未配置完成',
  empty: '未收到 SSO 登录凭证',
}
const ssoErrorMsg = ref('')

const s1 = reactive({ name: '', title: '', email: '', password: '', agree: false })
const s2 = reactive({ company: '', size: '', role: '' })
const pwdStrength = ref(0)

onMounted(async () => {
  // 解析 SSO 回带的错误（callback 失败时会回到 /register?invite=...&sso_error=...&msg=...）
  if (import.meta.client) {
    const kind = String(route.query.sso_error || '').trim()
    if (kind) {
      const base = SSO_ERROR_LABELS[kind] || 'SSO 登录失败'
      const detail = String(route.query.msg || '').trim()
      ssoErrorMsg.value = detail ? `${base}：${detail}` : base
      const url = new URL(window.location.href)
      url.searchParams.delete('sso_error')
      url.searchParams.delete('msg')
      window.history.replaceState({}, '', url.pathname + url.search)
    }
  }
  if (!inviteMode.value) return
  try {
    const data = await get<{ valid: boolean, owner_name?: string, expires_at?: string, reason?: string }>(
      `public/invitations/${encodeURIComponent(inviteToken.value)}`,
    )
    inviteCheck.valid = !!data.valid
    inviteCheck.ownerName = data.owner_name || ''
  }
  catch (e: any) {
    inviteCheck.valid = false
    inviteCheck.message = e?.message || '邀请链接校验失败'
  }
  finally {
    inviteCheck.checked = true
  }
})

const steps = [
  { label: '创建账户' },
  { label: '工作场景' },
  { label: '开始使用' },
]

const roles = ['产品经理', '业务分析师', '项目经理', '研发/设计负责人']

const nextSteps = [
  '进入你的专属工作台',
  '创建第一条需求文档',
  '添加产品线与迭代管理需求',
]

async function submitRegister() {
  if (!s1.agree) {
    alert('请先同意服务条款')
    return
  }
  const username = s1.email.trim()
  if (!username || !s1.password) {
    alert('请填写邮箱与密码')
    return
  }
  if (s1.password.length < 6) {
    alert('密码长度不能少于 6 位')
    return
  }
  registering.value = true
  try {
    const path = inviteMode.value
      ? `public/invitations/${encodeURIComponent(inviteToken.value)}/register`
      : 'v1/auth/customer/register'
    const data = await post<{ account: string, token: string }>(path, {
      username,
      account: username,
      password: s1.password,
      name: s1.name || username,
    })
    auth.setSession(data.token, data.account)
    consoleEntryUrl.value = auth.consoleEntryUrl('/dashboard')
    goStep(3)
  }
  catch (e: any) {
    alert(e?.message || '注册失败')
  }
  finally {
    registering.value = false
  }
}

const trustSignals = [
  { icon: '<svg width="14" height="14" fill="currentColor" viewBox="0 0 20 20"><path fill-rule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clip-rule="evenodd"/></svg>', text: '数据加密存储' },
  { icon: '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>', text: 'AI 原生需求协作' },
  { icon: '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>', text: '订阅开通后即可使用' },
]

function stepClass(n: number) {
  if (step.value > n) return 'step-done'
  if (step.value === n) return 'step-active'
  return 'step-idle'
}

function goStep(n: number) {
  step.value = n
}

function calcPwdStrength() {
  const p = s1.password
  let s = 0
  if (p.length >= 8) s++
  if (/[A-Z]/.test(p)) s++
  if (/[0-9]/.test(p)) s++
  if (/[^A-Za-z0-9]/.test(p)) s++
  pwdStrength.value = s
}

const pwdStrengthLabel = computed(() => {
  const labels = ['', '弱', '一般', '较强', '强']
  return labels[pwdStrength.value] || ''
})
const pwdStrengthColor = computed(() => {
  const colors = ['', 'bg-danger', 'bg-warning', 'bg-primary', 'bg-accent']
  return colors[pwdStrength.value] || ''
})
const pwdStrengthTextColor = computed(() => {
  const colors = ['', 'text-danger', 'text-warning', 'text-primary', 'text-accent']
  return colors[pwdStrength.value] || ''
})
</script>

<style scoped>
.register-root {
  min-height: 100vh;
  background: linear-gradient(135deg, #f8fafc 0%, #eff6ff 100%);
  font-family: var(--font-sans);
  display: flex; flex-direction: column;
}

.reg-nav {
  background: #fff; border-bottom: 1px solid var(--gray-100);
  padding: 14px 32px; display: flex; align-items: center; justify-content: space-between;
}
.reg-logo { display: flex; align-items: center; gap: 10px; }
.logo-icon { width: 34px; height: 34px; border-radius: 10px; background: linear-gradient(135deg, var(--primary-600), #0ea5e9); display: flex; align-items: center; justify-content: center; }
.logo-name { font-size: 20px; font-weight: 800; color: var(--gray-900); }
.logo-name span { color: var(--primary-600); }
.reg-nav-hint { font-size: 14px; color: var(--gray-500); }
.form-link { color: var(--primary-600); font-weight: 600; }

.register-body { flex: 1; display: flex; align-items: flex-start; justify-content: center; padding: 48px 24px; }
.register-wrap { width: 100%; max-width: 520px; }

/* Steps */
.steps-row { display: flex; align-items: center; justify-content: center; margin-bottom: 36px; }
.step-item { display: flex; align-items: center; gap: 8px; }
.step-circle { width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 14px; font-weight: 700; transition: all .2s; }
.step-active { background: var(--primary-600); color: #fff; }
.step-done { background: var(--accent-500); color: #fff; }
.step-idle { background: var(--gray-200); color: var(--gray-500); }
.step-label { font-size: 13px; font-weight: 500; color: var(--gray-400); }
.step-label-active { color: var(--gray-800); font-weight: 700; }
.step-label-done { color: var(--accent-600); }
.step-line { width: 48px; height: 2px; background: var(--gray-200); margin: 0 8px; transition: background .3s; }
.step-line.done { background: var(--accent-500); }
@media (max-width: 480px) {
  .step-label { display: none; }
  .step-line { width: 32px; }
}

/* Form card */
.form-card { background: #fff; border: 1px solid var(--gray-100); border-radius: 24px; padding: 40px; box-shadow: var(--shadow-md); }
.form-card-title { font-size: 22px; font-weight: 800; color: var(--gray-900); margin-bottom: 4px; }
.form-card-sub { font-size: 14px; color: var(--gray-500); margin-bottom: 28px; }
.text-center { text-align: center; }

.field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.field { display: flex; flex-direction: column; gap: 6px; margin-bottom: 4px; }
.field-label { font-size: 14px; font-weight: 600; color: var(--gray-700); }
.field-input { width: 100%; padding: 12px 14px; border: 1.5px solid var(--gray-200); border-radius: 12px; font-size: 14.5px; color: var(--gray-800); background: #fff; outline: none; transition: border-color .2s, box-shadow .2s; }
.field-input:hover { border-color: var(--gray-300); }
.field-input:focus { border-color: var(--primary-500); box-shadow: 0 0 0 3px rgba(37,99,235,.1); }
.field-checkbox { width: 15px; height: 15px; margin-top: 2px; accent-color: var(--primary-600); }

/* Password strength */
.pwd-strength-bar { display: flex; gap: 4px; margin-top: 8px; }
.pwd-bar-seg { flex: 1; height: 4px; border-radius: 99px; background: var(--gray-200); transition: background .2s; }
.bg-danger { background: var(--danger); }
.bg-warning { background: var(--warning); }
.bg-primary { background: var(--primary-500); }
.bg-accent { background: var(--accent-500); }
.pwd-strength-label { font-size: 12px; font-weight: 600; margin-top: 4px; }
.text-danger { color: var(--danger); }
.text-warning { color: var(--warning); }
.text-primary { color: var(--primary-600); }
.text-accent { color: var(--accent-600); }

/* Buttons */
.submit-btn { width: 100%; padding: 14px; font-size: 15px; font-weight: 700; background: var(--primary-600); color: #fff; border: none; border-radius: 12px; cursor: pointer; box-shadow: var(--shadow-blue); transition: all .18s; }
.submit-btn:hover { background: var(--primary-700); transform: translateY(-1px); }
.btn-back { flex: 1; padding: 14px; font-size: 14px; font-weight: 600; border: 1.5px solid var(--gray-200); background: #fff; color: var(--gray-600); border-radius: 12px; cursor: pointer; transition: background .15s; }
.btn-back:hover { background: var(--gray-50); }

.or-divider { display: flex; align-items: center; gap: 12px; margin: 20px 0; }
.div-line { flex: 1; height: 1px; background: var(--gray-200); }
.div-text { font-size: 12.5px; color: var(--gray-400); }
.sso-btn { display: flex; align-items: center; justify-content: center; gap: 10px; width: 100%; padding: 12px; border: 1.5px solid var(--gray-200); background: #fff; border-radius: 12px; font-size: 14px; font-weight: 500; color: var(--gray-700); cursor: pointer; transition: background .15s; text-decoration: none; }
.sso-btn:hover { background: var(--gray-50); }
.reg-divider { display: flex; align-items: center; gap: 12px; margin: 16px 0; }
.reg-divider-line { flex: 1; height: 1px; background: var(--gray-200); }
.reg-divider-text { font-size: 12.5px; color: var(--gray-400); white-space: nowrap; }
.sso-error { background: #fef2f2; border: 1px solid #fecaca; border-radius: 10px; padding: 10px 14px; font-size: 13px; color: #dc2626; margin-bottom: 14px; }

/* Roles */
.role-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.role-option { display: flex; align-items: center; gap: 8px; padding: 12px 14px; border: 1.5px solid var(--gray-200); border-radius: 12px; font-size: 14px; color: var(--gray-700); cursor: pointer; transition: all .18s; }
.role-option:hover { border-color: var(--primary-400); background: var(--primary-50); }
.role-option.selected { border-color: var(--primary-500); background: var(--primary-50); color: var(--primary-700); font-weight: 600; }

/* Success */
.success-icon { width: 80px; height: 80px; border-radius: 50%; background: var(--accent-500); display: flex; align-items: center; justify-content: center; margin: 0 auto; box-shadow: 0 8px 24px rgba(16,185,129,.3); }
.next-steps { background: var(--primary-50); border-radius: 16px; padding: 20px 24px; text-align: left; margin-top: 20px; }
.next-steps-title { font-size: 14px; font-weight: 700; color: var(--gray-800); margin-bottom: 14px; }
.next-steps-list { list-style: none; display: flex; flex-direction: column; gap: 10px; }
.next-steps-list li { display: flex; align-items: center; gap: 12px; font-size: 14px; color: var(--gray-600); }
.ns-num { width: 24px; height: 24px; border-radius: 50%; background: var(--primary-100); color: var(--primary-600); font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; }

/* PM features list */
.pm-features {
  list-style: none; margin: 0 0 8px; padding: 16px 18px;
  background: var(--primary-50); border-radius: 12px;
  display: flex; flex-direction: column; gap: 8px;
  font-size: 14px; color: var(--gray-700);
}
.pm-features li::before {
  content: '✓ '; color: var(--primary-600); font-weight: 700;
}

/* Trust */
.trust-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 20px; margin-top: 24px; }
.trust-item { display: flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--gray-400); }

/* Step transition */
.step-fade-enter-active, .step-fade-leave-active { transition: all .3s ease; }
.step-fade-enter-from { opacity: 0; transform: translateX(20px); }
.step-fade-leave-to { opacity: 0; transform: translateX(-20px); }
</style>
