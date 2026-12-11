<template>
  <div>
    <!-- Header -->
    <section class="pricing-hero">
      <div class="container">
        <div class="overline" style="text-align:center;">定价方案</div>
        <h1 class="h1" style="text-align:center;color:var(--gray-900);margin-top:12px;">简单透明，按需选择</h1>
        <p class="lead" style="text-align:center;margin-top:16px;max-width:640px;margin-left:auto;margin-right:auto;">
          免费版注册即用；升级版在工作台一键申请，由运营审核开通后即可使用预览台 AI 助手；专业版支持 1 个主账号与最多 10 个子账号协作。
        </p>
      </div>
    </section>

    <!-- Plans -->
    <section class="plans-section">
      <div class="container">
        <div class="plans-grid">
          <div class="plan-card">
            <div class="plan-header">
              <h3 class="plan-name">免费版</h3>
              <p class="plan-tagline">个人产品经理快速上手</p>
            </div>
            <div class="plan-price-wrap">
              <span class="plan-price-big">¥0</span>
              <span class="plan-price-period">/永久</span>
            </div>
            <p class="plan-price-note">注册即用，含基础工作台功能模块</p>
            <NuxtLink to="/register" class="plan-cta plan-cta-outline">免费注册</NuxtLink>
            <ul class="plan-features">
              <li v-for="f in freeFeatures" :key="f" class="plan-feature">
                <span class="plan-check-icon">
                  <svg width="10" height="10" fill="none" stroke="var(--accent-600)" stroke-width="2.5" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>
                </span>
                {{ f }}
              </li>
            </ul>
          </div>

          <div class="plan-card plan-card-popular">
            <div class="popular-ribbon">个人推荐</div>
            <div class="plan-header">
              <h3 class="plan-name" style="color:#fff;">升级版</h3>
              <p class="plan-tagline" style="color:rgba(255,255,255,.65);">免费版 + 预览台 AI 助手</p>
            </div>
            <div class="plan-price-wrap">
              <span class="plan-price-big" style="font-size:32px;">申请开通</span>
            </div>
            <p class="plan-price-note" style="color:rgba(255,255,255,.45);">工作台一键申请，运营审核后生效</p>
            <NuxtLink to="/login?redirect=/upgrade" class="plan-cta plan-cta-white">进入工作台申请</NuxtLink>
            <ul class="plan-features" style="color:rgba(255,255,255,.8);">
              <li v-for="f in plusFeatures" :key="f" class="plan-feature">
                <span class="plan-check-icon" style="background:rgba(52,211,153,.15);">
                  <svg width="10" height="10" fill="none" stroke="var(--accent-400)" stroke-width="2.5" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>
                </span>
                {{ f }}
              </li>
            </ul>
          </div>

          <div class="plan-card">
            <div class="plan-header">
              <h3 class="plan-name">专业版</h3>
              <p class="plan-tagline">主账号 + 子账号团队协作</p>
            </div>
            <div class="plan-price-wrap">
              <span class="plan-price-big" style="font-size:32px;">联系开通</span>
            </div>
            <p class="plan-price-note">运营后台人工开通，暂无在线支付</p>
            <a href="mailto:support@pm-workbench.com" class="plan-cta plan-cta-outline">联系开通专业版</a>
            <ul class="plan-features">
              <li v-for="f in proFeatures" :key="f" class="plan-feature">
                <span class="plan-check-icon">
                  <svg width="10" height="10" fill="none" stroke="var(--accent-600)" stroke-width="2.5" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>
                </span>
                {{ f }}
              </li>
            </ul>
          </div>
        </div>
        <p class="plans-enterprise-note">
          需要私有化部署、定制功能或超过 10 个子账号？
          <a href="mailto:support@pm-workbench.com">联系销售</a>
        </p>
      </div>
    </section>

    <!-- Comparison Table -->
    <section class="compare-section">
      <div class="container">
        <h2 class="h2" style="text-align:center;color:var(--gray-900);margin-bottom:48px;">功能对比详情</h2>
        <div class="compare-wrap">
          <table class="compare-table">
            <thead>
              <tr>
                <th class="compare-th-first">功能</th>
                <th class="compare-th">免费版</th>
                <th class="compare-th compare-th-popular">升级版</th>
                <th class="compare-th">专业版</th>
              </tr>
            </thead>
            <tbody>
              <template v-for="group in compareGroups" :key="group.title">
                <tr class="compare-group-row">
                  <td colspan="4">{{ group.title }}</td>
                </tr>
                <tr v-for="row in group.rows" :key="row.feature">
                  <td class="compare-td-feature">{{ row.feature }}</td>
                  <td v-for="v in row.values" :key="String(v)" class="compare-td" :class="v.highlight ? 'compare-td-popular' : ''">
                    <span v-if="v.icon === 'check'" class="compare-check">✓</span>
                    <span v-else-if="v.icon === 'dash'" class="compare-dash">—</span>
                    <span v-else>{{ v.text }}</span>
                  </td>
                </tr>
              </template>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <!-- FAQ -->
    <section class="pricing-faq">
      <div class="container">
        <h2 class="h2" style="text-align:center;color:var(--gray-900);margin-bottom:48px;">常见问题</h2>
        <div class="faq-list">
          <div v-for="(faq, i) in faqs" :key="faq.q" class="faq-item" @click="toggleFaq(i)">
            <div class="faq-q">
              {{ faq.q }}
              <svg class="faq-arrow" :class="{ open: activeFaq === i }" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>
            </div>
            <Transition name="accordion">
              <div v-if="activeFaq === i" class="faq-a">{{ faq.a }}</div>
            </Transition>
          </div>
        </div>
        <p style="text-align:center;margin-top:32px;font-size:14px;color:var(--gray-500);">
          更多问题？<NuxtLink to="/faq" style="color:var(--primary-600);font-weight:600;">查看完整 FAQ</NuxtLink>
        </p>
      </div>
    </section>

    <!-- CTA -->
    <section class="pricing-cta">
      <div class="container">
        <div class="pricing-cta-inner">
          <h2 class="h2" style="color:#fff;margin-bottom:12px;">准备好开始了吗？</h2>
          <p style="color:rgba(255,255,255,.6);font-size:17px;margin-bottom:32px;">免费注册即用基础功能；想用 AI 助手，登录后一键申请升级版；团队协作请联系开通专业版。</p>
          <div style="display:flex;flex-wrap:wrap;gap:12px;justify-content:center;">
            <NuxtLink to="/register" class="btn btn-white">立即免费注册</NuxtLink>
            <a href="mailto:support@pm-workbench.com" class="btn btn-ghost-white">联系运营开通</a>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
useHead({ title: '定价方案 — 产品经理 AI 工作台' })

const activeFaq = ref<number | null>(null)

function toggleFaq(i: number) {
  activeFaq.value = activeFaq.value === i ? null : i
}

const freeFeatures = [
  '1 个主账号',
  '需求文档与需求池',
  '原型预览台（不含 AI 助手）',
  '知识库与竞品分析',
  'MCP 集成（Cursor）',
]

const plusFeatures = [
  '免费版的全部功能',
  '预览台「AI 助手」可用',
  '原型阅读、PRD 提问、批注调整',
  '工作台一键提交申请',
  '运营审核后自动生效',
]

const proFeatures = [
  '升级版的全部功能',
  '1 主账号 + 最多 10 个子账号',
  '子账号共享同一租户数据',
  '主账号管理团队账号',
  'MCP Key 由主账号统一配置',
  '运营后台人工开通',
]

const compareGroups = [
  {
    title: '账号与协作',
    rows: [
      { feature: '主账号数', values: [{ text: '1' }, { text: '1', highlight: true }, { text: '1' }] },
      { feature: '子账号数', values: [{ text: '0' }, { text: '0', highlight: true }, { text: '最多 10' }] },
      { feature: '团队管理', values: [{ icon: 'dash' }, { icon: 'dash', highlight: true }, { icon: 'check' }] },
    ],
  },
  {
    title: '工作台能力',
    rows: [
      { feature: '需求文档', values: [{ icon: 'check' }, { icon: 'check', highlight: true }, { icon: 'check' }] },
      { feature: '需求池', values: [{ icon: 'check' }, { icon: 'check', highlight: true }, { icon: 'check' }] },
      { feature: '原型预览', values: [{ icon: 'check' }, { icon: 'check', highlight: true }, { icon: 'check' }] },
      { feature: '预览台 AI 助手', values: [{ icon: 'dash' }, { icon: 'check', highlight: true }, { icon: 'check' }] },
      { feature: '知识库', values: [{ icon: 'check' }, { icon: 'check', highlight: true }, { icon: 'check' }] },
      { feature: 'MCP 集成', values: [{ icon: 'check' }, { icon: 'check', highlight: true }, { icon: 'check' }] },
    ],
  },
  {
    title: '开通方式',
    rows: [
      { feature: '注册即用', values: [{ icon: 'check' }, { icon: 'dash', highlight: true }, { icon: 'dash' }] },
      { feature: '工作台申请', values: [{ icon: 'dash' }, { icon: 'check', highlight: true }, { icon: 'dash' }] },
      { feature: '运营开通', values: [{ icon: 'dash' }, { icon: 'dash', highlight: true }, { icon: 'check' }] },
      { feature: '多租户隔离', values: [{ icon: 'check' }, { icon: 'check', highlight: true }, { icon: 'check' }] },
    ],
  },
]

const faqs = [
  { q: '三档套餐的核心区别？', a: '免费版只有工作台基础功能（需求文档、原型预览、需求池、知识库等）；升级版在免费版基础上增加「预览台 AI 助手」，可在原型预览中调用 AI 协助阅读 PRD 和调整原型；专业版在升级版基础上增加 1 主 + 最多 10 子账号的团队协作能力。' },
  { q: '如何开通升级版？', a: '注册并登录工作台后，在右上角下拉菜单中点击「申请升级版」，填写备注后提交申请。运营审核通过后即生效，刷新页面即可看到预览台的 AI 助手入口。' },
  { q: '如何开通专业版？', a: '专业版涉及多账号配置，请邮件联系运营，或在管理后台由管理员手动调整套餐。' },
  { q: '子账号数据是否共享？', a: '是。专业版子账号与主账号共用同一租户（prd/{short_id}、reference/{short_id}），便于团队协作。' },
]
</script>

<style scoped>
.pricing-hero { padding: 120px 0 60px; }

.plans-section { padding: 20px 0 80px; }
.plans-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; align-items: start; }
.plans-grid--two { grid-template-columns: repeat(2, 1fr); max-width: 880px; margin: 0 auto; }
.plans-enterprise-note { text-align: center; margin-top: 28px; font-size: 14px; color: var(--gray-500); }
.plans-enterprise-note a { color: var(--primary-600); font-weight: 600; }

.plan-card { background: #fff; border: 1.5px solid var(--gray-200); border-radius: 24px; padding: 36px; position: relative; transition: transform .22s, box-shadow .22s; }
.plan-card:hover { transform: translateY(-4px); box-shadow: var(--shadow-lg); }
.plan-card-popular {
  background: linear-gradient(160deg, var(--primary-900) 0%, var(--primary-700) 60%, #0ea5e9 100%);
  border-color: transparent;
  box-shadow: 0 0 0 2px var(--primary-600), 0 20px 40px rgba(37,99,235,.25);
  color: #fff;
}
.plan-card-popular .plan-name { color: #fff; }
.popular-ribbon { position: absolute; top: -14px; left: 50%; transform: translateX(-50%); background: var(--accent-500); color: #fff; font-size: 12px; font-weight: 700; padding: 4px 18px; border-radius: 99px; white-space: nowrap; }

.plan-header { margin-bottom: 24px; }
.plan-name { font-size: 20px; font-weight: 800; color: var(--gray-900); margin-bottom: 4px; }
.plan-tagline { font-size: 14px; color: var(--gray-500); }
.plan-price-wrap { display: flex; align-items: flex-end; gap: 8px; margin-bottom: 6px; }
.plan-price-big { font-size: 48px; font-weight: 900; color: var(--gray-900); line-height: 1; letter-spacing: -.04em; }
.plan-card-popular .plan-price-big { color: #fff; }
.plan-price-period { font-size: 14px; color: var(--gray-400); padding-bottom: 6px; }
.plan-price-note { font-size: 12px; color: var(--gray-400); margin-bottom: 24px; }

.plan-cta { display: block; text-align: center; padding: 13px; font-size: 15px; font-weight: 600; border-radius: 12px; margin-bottom: 28px; transition: all .18s; }
.plan-cta-outline { border: 2px solid var(--primary-600); color: var(--primary-600); background: transparent; }
.plan-cta-outline:hover { background: var(--primary-50); }
.plan-cta-white { background: #fff; color: var(--primary-700); box-shadow: var(--shadow-md); }
.plan-cta-white:hover { background: var(--primary-50); transform: translateY(-1px); }
.plan-cta-dark { background: var(--gray-900); color: #fff; }
.plan-cta-dark:hover { background: var(--gray-700); }

.plan-features { list-style: none; display: flex; flex-direction: column; gap: 10px; }
.plan-feature { display: flex; align-items: center; gap: 10px; font-size: 14px; color: var(--gray-600); }
.plan-feature.disabled { color: var(--gray-300); }
.plan-card-popular .plan-feature { color: rgba(255,255,255,.8); }
.plan-feature-highlight { font-weight: 700; color: #fff; }
.plan-check-icon { width: 20px; height: 20px; border-radius: 50%; background: var(--accent-50); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }

.compare-section { padding: 80px 0; background: var(--gray-50); }
.compare-wrap { overflow-x: auto; border-radius: 20px; border: 1px solid var(--gray-200); box-shadow: var(--shadow-sm); }
.compare-table { width: 100%; border-collapse: collapse; background: #fff; font-size: 14px; }
.compare-th-first { text-align: left; padding: 18px 24px; font-weight: 600; color: var(--gray-600); background: var(--gray-50); border-bottom: 1px solid var(--gray-200); width: 40%; }
.compare-th { text-align: center; padding: 18px 16px; font-weight: 600; color: var(--gray-600); background: var(--gray-50); border-bottom: 1px solid var(--gray-200); }
.compare-th-popular { color: var(--primary-600); background: var(--primary-50); }
.compare-group-row td { background: var(--gray-50); padding: 12px 24px; font-size: 12px; font-weight: 700; color: var(--gray-500); text-transform: uppercase; letter-spacing: .06em; border-top: 1px solid var(--gray-200); }
.compare-td-feature { padding: 16px 24px; color: var(--gray-700); border-bottom: 1px solid var(--gray-100); }
.compare-td { text-align: center; padding: 16px; color: var(--gray-600); border-bottom: 1px solid var(--gray-100); }
.compare-td-popular { background: var(--primary-50); }
.compare-check { color: var(--accent-600); font-weight: 700; font-size: 16px; }
.compare-dash { color: var(--gray-300); font-size: 18px; }

.pricing-faq { padding: 80px 0; }
.faq-list { max-width: 720px; margin: 0 auto; display: flex; flex-direction: column; gap: 12px; }
.faq-item { background: #fff; border: 1px solid var(--gray-200); border-radius: 16px; overflow: hidden; cursor: pointer; transition: border-color .2s; }
.faq-item:hover { border-color: var(--primary-300); }
.faq-q { display: flex; align-items: center; justify-content: space-between; padding: 20px 24px; font-size: 15px; font-weight: 600; color: var(--gray-800); gap: 16px; }
.faq-arrow { flex-shrink: 0; color: var(--gray-400); transition: transform .25s; }
.faq-arrow.open { transform: rotate(180deg); color: var(--primary-600); }
.faq-a { padding: 0 24px 20px; font-size: 14px; color: var(--gray-600); line-height: 1.7; border-top: 1px solid var(--gray-100); padding-top: 16px; }

.pricing-cta { padding: 80px 0; }
.pricing-cta-inner {
  background: linear-gradient(135deg, var(--primary-900), var(--primary-700));
  border-radius: 28px; padding: 64px; text-align: center;
  position: relative; overflow: hidden;
}

.accordion-enter-active, .accordion-leave-active { transition: all .25s ease; max-height: 300px; overflow: hidden; }
.accordion-enter-from, .accordion-leave-to { max-height: 0; opacity: 0; }

@media (max-width: 1024px) {
  .plans-grid { grid-template-columns: 1fr; max-width: 440px; margin: 0 auto; }
}
@media (max-width: 768px) {
  .pricing-hero { padding: 80px 0 40px; }
  .pricing-cta-inner { padding: 40px 24px; }
}
</style>
