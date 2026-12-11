<template>
  <div>
    <!-- Hero -->
    <section class="faq-hero grad-hero">
      <div class="faq-hero-dots"></div>
      <div class="container" style="position:relative;z-index:2;padding-top:140px;padding-bottom:64px;text-align:center;">
        <div class="overline" style="color:rgba(255,255,255,.65);margin-bottom:12px;">FAQ</div>
        <h1 class="h1" style="color:#fff;margin-bottom:16px;">常见问题解答</h1>
        <p style="color:rgba(255,255,255,.65);font-size:17px;margin-bottom:32px;">
          找不到答案？<a href="mailto:support@pm-workbench.com" style="color:#fff;font-weight:600;text-decoration:underline;">联系我们的支持团队</a>
        </p>
        <!-- Search -->
        <div class="faq-search-wrap">
          <svg class="search-icon" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/></svg>
          <input v-model="searchQuery" type="text" class="faq-search" placeholder="搜索问题，例如：数据迁移、API、退款…" />
          <button v-if="searchQuery" @click="searchQuery = ''" class="search-clear">✕</button>
        </div>
      </div>
    </section>

    <!-- FAQ Content -->
    <section class="faq-main">
      <div class="container">
        <!-- Categories -->
        <div class="categories">
          <button v-for="cat in categories" :key="cat.id" @click="activeCategory = cat.id"
            :class="['cat-btn', { active: activeCategory === cat.id }]">
            {{ cat.label }}
          </button>
        </div>

        <!-- Items -->
        <div class="faq-list">
          <template v-if="filteredFaqs.length > 0">
            <div v-for="(faq, i) in filteredFaqs" :key="faq.q" class="faq-item" @click="toggleItem(i)">
              <div class="faq-q">
                <span>{{ faq.q }}</span>
                <svg class="faq-arrow" :class="{ open: openItem === i }" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>
              </div>
              <Transition name="accordion">
                <div v-if="openItem === i" class="faq-a" v-html="faq.a"></div>
              </Transition>
            </div>
          </template>
          <div v-else class="no-result">
            <div class="no-result-icon">🔍</div>
            <p class="no-result-title">没有找到相关问题</p>
            <p class="no-result-sub">试试其他关键词，或<a href="mailto:support@pm-workbench.com" style="color:var(--primary-600);">直接联系我们</a></p>
          </div>
        </div>

        <!-- Contact cards -->
        <div class="contact-cards">
          <div v-for="card in contactCards" :key="card.title" class="contact-card">
            <div class="contact-emoji">{{ card.emoji }}</div>
            <h3 class="contact-title">{{ card.title }}</h3>
            <p class="contact-desc">{{ card.desc }}</p>
            <a :href="card.link" class="contact-link">{{ card.action }}</a>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
useHead({ title: '常见问题 FAQ — 产品经理 AI 工作台' })

const searchQuery = ref('')
const activeCategory = ref('all')
const openItem = ref<number | null>(null)

function toggleItem(i: number) {
  openItem.value = openItem.value === i ? null : i
}

const categories = [
  { id: 'all', label: '全部' },
  { id: 'sub', label: '订阅与开通' },
  { id: 'feature', label: '功能使用' },
  { id: 'data', label: '数据与安全' },
  { id: 'tech', label: '技术与集成' },
  { id: 'support', label: '服务支持' },
]

const allFaqs = [
  {
    cat: 'sub', q: '注册后为什么不能立即使用工作台？',
    a: 'v0.1 采用<strong>人工开通订阅</strong>：注册成功后账户为订阅用户（subscriber），需管理员在管理后台为您 grant 对应套餐，方可访问 <code>/api/v1/pm/*</code> 工作台接口。',
    keywords: '注册 开通 订阅 等待',
  },
  {
    cat: 'sub', q: '目前支持在线支付吗？',
    a: '暂未接入支付网关。如需升级套餐或企业版，请邮件联系运营：<a href="mailto:support@pm-workbench.com">support@pm-workbench.com</a>。',
    keywords: '支付 付费 价格',
  },
  {
    cat: 'sub', q: '套餐可以更换吗？',
    a: '可以。由运营在管理后台调整您的订阅计划或停用（revoke）。更换后重新登录用户工作台即可生效。',
    keywords: '升级 降级 套餐',
  },
  {
    cat: 'feature', q: 'v0.1 工作台包含哪些功能？',
    a: '当前版本包含：<strong>Dashboard</strong>、<strong>需求文档</strong>列表与编辑、<strong>需求池</strong>（JSON API）。竞品分析与原型预览为路由占位，将在 v0.2 从 Demo 完整迁移。',
    keywords: '功能 文档 需求池 dashboard',
  },
  {
    cat: 'feature', q: 'AI 需求助手能做什么？',
    a: 'AI 能力用于辅助 PRD 撰写、用户故事生成、验收标准补全与需求完整性检查（具体能力随版本迭代）。<strong>升级版</strong>与<strong>专业版</strong>套餐均包含预览台 AI 助手；免费版不含 AI 助手。',
    keywords: 'AI PRD 用户故事',
  },
  {
    cat: 'feature', q: '管理后台和用户工作台有什么区别？',
    a: '<strong>管理后台</strong>供 staff 账号使用，负责套餐 CRUD 与订阅用户开通。<strong>用户工作台</strong>供 subscriber 使用，管理自己的需求文档与需求池数据。',
    keywords: '管理后台 工作台 区别',
  },
  {
    cat: 'data', q: '我的数据安全吗？如何隔离？',
    a: '工作台 workspace/pool 数据按 <strong>user_id</strong> 隔离存储。传输使用 HTTPS，存储加密由部署环境保障。请勿在文档中存放密钥等敏感信息。',
    keywords: '数据安全 隔离 隐私',
  },
  {
    cat: 'data', q: '可以从旧 Demo 或 Markdown 导入吗？',
    a: '可参考「产品经理工作流」Demo 的数据结构，通过 API 或后续提供的迁移脚本导入。企业版可联系运营协助迁移。',
    keywords: '导入 迁移 demo markdown',
  },
  {
    cat: 'tech', q: '提供哪些 API？',
    a: 'Node 工作台 API 提供客户注册/登录（<code>POST /api/v1/auth/customer/*</code>）、<code>GET/PUT /api/workspace</code>、<code>GET/PUT /api/pool</code> 及 <code>GET /api/auth/profile</code>（含 <code>plan_tier</code>：free / plus / pro）。请求须携带 Bearer JWT。',
    keywords: 'API JWT workspace pool',
  },
  {
    cat: 'tech', q: '支持私有化部署吗？',
    a: '企业版可选私有化部署。请<a href="mailto:support@pm-workbench.com" style="color:var(--primary-600);">联系运营</a>了解部署方式与 SLA。',
    keywords: '私有化 部署 企业',
  },
  {
    cat: 'support', q: '遇到问题如何获得支持？',
    a: '请发送邮件至 support@pm-workbench.com，说明账号与问题截图。专业版与企业版用户享有优先响应。',
    keywords: '客服 支持 联系',
  },
  {
    cat: 'support', q: '有入门文档吗？',
    a: '可参阅项目内《产品经理 AI 工作台》产品规划、v0.1 版本规划及脚手架 03-技术方案设计目录下的 US 文档。',
    keywords: '文档 教程 入门',
  },
]

const filteredFaqs = computed(() => {
  const q = searchQuery.value.toLowerCase().trim()
  return allFaqs.filter(faq => {
    const matchCat = activeCategory.value === 'all' || faq.cat === activeCategory.value
    const matchSearch = !q || faq.q.toLowerCase().includes(q) || faq.keywords.toLowerCase().includes(q)
    return matchCat && matchSearch
  })
})

watch([searchQuery, activeCategory], () => {
  openItem.value = null
})

const contactCards = [
  { emoji: '💬', title: '开通咨询', desc: '工作日 9:00-18:00', link: 'mailto:support@pm-workbench.com', action: '邮件咨询' },
  { emoji: '📧', title: '发送邮件', desc: 'support@pm-workbench.com', link: 'mailto:support@pm-workbench.com', action: '发送邮件' },
  { emoji: '📚', title: '产品文档', desc: '产品规划与技术方案', link: '/about', action: '了解产品' },
]
</script>

<style scoped>
.faq-hero { position: relative; overflow: hidden; }
.faq-hero-dots { position: absolute; inset: 0; opacity: .1; background-image: radial-gradient(circle at 50% 50%, #fff 1px, transparent 1px); background-size: 50px 50px; }

.faq-search-wrap {
  position: relative; max-width: 540px; margin: 0 auto;
}
.search-icon { position: absolute; left: 16px; top: 50%; transform: translateY(-50%); color: var(--gray-400); pointer-events: none; }
.faq-search {
  width: 100%; background: #fff; color: var(--gray-800);
  border: none; outline: none; border-radius: 16px;
  padding: 16px 44px; font-size: 15px;
  box-shadow: 0 8px 32px rgba(0,0,0,.15);
}
.faq-search:focus { box-shadow: 0 8px 32px rgba(0,0,0,.2), 0 0 0 3px rgba(255,255,255,.3); }
.search-clear { position: absolute; right: 16px; top: 50%; transform: translateY(-50%); background: none; border: none; cursor: pointer; color: var(--gray-400); font-size: 14px; }

.faq-main { padding: 64px 0 96px; }

.categories { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; margin-bottom: 48px; }
.cat-btn { padding: 8px 20px; border-radius: 99px; font-size: 14px; font-weight: 600; border: none; cursor: pointer; background: var(--gray-100); color: var(--gray-600); transition: all .18s; }
.cat-btn:hover { background: var(--gray-200); }
.cat-btn.active { background: var(--primary-600); color: #fff; }

.faq-list { max-width: 760px; margin: 0 auto 64px; display: flex; flex-direction: column; gap: 12px; }
.faq-item { background: #fff; border: 1px solid var(--gray-200); border-radius: 16px; overflow: hidden; cursor: pointer; transition: border-color .2s, box-shadow .2s; }
.faq-item:hover { border-color: var(--primary-300); box-shadow: var(--shadow-sm); }
.faq-q { display: flex; align-items: center; justify-content: space-between; padding: 20px 24px; font-size: 15.5px; font-weight: 600; color: var(--gray-800); gap: 16px; }
.faq-arrow { flex-shrink: 0; color: var(--gray-400); transition: transform .25s; }
.faq-arrow.open { transform: rotate(180deg); color: var(--primary-600); }
.faq-a { padding: 0 24px 20px; border-top: 1px solid var(--gray-100); padding-top: 16px; font-size: 14.5px; color: var(--gray-600); line-height: 1.75; }

.no-result { text-align: center; padding: 64px 0; }
.no-result-icon { font-size: 48px; margin-bottom: 16px; }
.no-result-title { font-size: 17px; font-weight: 600; color: var(--gray-700); margin-bottom: 8px; }
.no-result-sub { font-size: 14px; color: var(--gray-400); }

.contact-cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; max-width: 760px; margin: 0 auto; }
.contact-card { background: var(--primary-50); border-radius: 20px; padding: 28px; text-align: center; }
.contact-emoji { font-size: 32px; margin-bottom: 12px; }
.contact-title { font-size: 16px; font-weight: 700; color: var(--gray-900); margin-bottom: 8px; }
.contact-desc { font-size: 13.5px; color: var(--gray-500); margin-bottom: 16px; }
.contact-link { font-size: 13.5px; font-weight: 600; color: var(--primary-600); transition: color .15s; }
.contact-link:hover { color: var(--primary-800); text-decoration: underline; }

.accordion-enter-active, .accordion-leave-active { transition: all .25s ease; max-height: 500px; overflow: hidden; }
.accordion-enter-from, .accordion-leave-to { max-height: 0; opacity: 0; }

@media (max-width: 768px) {
  .contact-cards { grid-template-columns: 1fr; max-width: 400px; }
}
</style>
