<template>
  <div>
    <!-- Blog List -->
    <div v-if="!currentPost">
      <!-- Hero -->
      <section class="blog-hero grad-hero">
        <div class="blog-hero-dots"></div>
        <div class="container" style="position:relative;z-index:2;padding-top:140px;padding-bottom:64px;text-align:center;">
          <div class="overline" style="color:rgba(255,255,255,.65);margin-bottom:12px;">产品经理 AI 工作台 · 博客</div>
          <h1 class="h1" style="color:#fff;margin-bottom:16px;">产品需求实践洞察</h1>
          <p style="color:rgba(255,255,255,.65);font-size:17px;">PRD 方法、需求池实践、AI 协作与版本更新，帮助产品团队持续进化。</p>
        </div>
      </section>

      <!-- Featured -->
      <div class="container">
        <div class="featured-card" @click="openPost('featured')">
          <div class="featured-left grad-hero">
            <span class="featured-badge">精选</span>
            <div>
              <div class="featured-meta">2026-05-21 · 产品实践</div>
              <h2 class="featured-title">从 Demo 到订阅 SaaS：产品经理工作流产品化笔记</h2>
              <p class="featured-desc">如何将已验证的需求文档、需求池 Demo 包装为可订阅产品？本文记录 v0.1 在脚手架、Go API 与 Vue 工作台上的关键决策。</p>
            </div>
            <div class="featured-author">
              <div class="author-avatar-sm">陈</div>
              <span>陈子豪 · 12 分钟阅读</span>
            </div>
          </div>
          <div class="featured-right">
            <h3 style="font-size:17px;font-weight:700;color:var(--gray-900);margin-bottom:16px;">文章要点</h3>
            <ul class="key-points">
              <li v-for="pt in featuredPoints" :key="pt">
                <span class="point-arrow">▶</span> {{ pt }}
              </li>
            </ul>
            <span class="read-more">阅读全文 →</span>
          </div>
        </div>
      </div>

      <!-- Categories -->
      <div class="container" style="margin-top:48px;">
        <div class="blog-cats">
          <button v-for="cat in blogCats" :key="cat.id" @click="activeCat = cat.id"
            :class="['blog-cat-btn', { active: activeCat === cat.id }]">{{ cat.label }}</button>
        </div>
      </div>

      <!-- Grid -->
      <div class="container">
        <div class="blog-grid">
          <div v-for="post in filteredPosts" :key="post.id" class="blog-card" @click="openPost(post.id)">
            <div class="blog-card-cover" :style="{ background: post.coverBg }">
              <span style="font-size:48px;">{{ post.emoji }}</span>
            </div>
            <div class="blog-card-body">
              <span class="blog-cat-tag" :style="{ color: post.catColor }">{{ post.catLabel }}</span>
              <h3 class="blog-card-title">{{ post.title }}</h3>
              <p class="blog-card-excerpt">{{ post.excerpt }}</p>
              <div class="blog-card-footer">
                <span>{{ post.author }} · {{ post.readTime }}</span>
                <span>{{ post.date }}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- Pagination -->
        <div class="pagination">
          <button class="page-btn active">1</button>
          <button class="page-btn">2</button>
          <button class="page-btn">3</button>
          <span style="color:var(--gray-400);padding:0 4px;">…</span>
          <button class="page-btn">8</button>
        </div>
      </div>
    </div>

    <!-- Post Detail -->
    <div v-else class="post-detail">
      <div class="container">
        <button class="back-btn" @click="currentPost = null">
          <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 19l-7-7 7-7"/></svg>
          返回博客列表
        </button>

        <div class="post-wrap">
          <span class="post-cat-label" :style="{ color: currentPostData?.catColor }">{{ currentPostData?.catLabel }}</span>
          <h1 class="post-title">{{ currentPostData?.title }}</h1>
          <div class="post-meta-row">
            <div class="post-author-chip">
              <div class="author-avatar" :style="{ background: currentPostData?.avatarBg }">{{ currentPostData?.authorInitial }}</div>
              {{ currentPostData?.author }}
            </div>
            <span>{{ currentPostData?.date }}</span>
            <span>{{ currentPostData?.readTime }}</span>
          </div>
          <div class="post-body" v-html="currentPostData?.body"></div>

          <!-- In-article CTA -->
          <div class="post-cta grad-hero">
            <h3 style="font-size:22px;font-weight:800;color:#fff;margin-bottom:8px;">准备好实践了吗？</h3>
            <p style="color:rgba(255,255,255,.7);margin-bottom:20px;">免费注册，开通订阅后即可使用需求文档与需求池协作。</p>
            <NuxtLink to="/register" class="btn btn-white" style="padding:12px 28px;font-size:14px;">免费开始 →</NuxtLink>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
useHead({ title: '博客 — 产品经理 AI 工作台' })

const currentPost = ref<string | null>(null)
const activeCat = ref('all')

const blogCats = [
  { id: 'all', label: '全部' },
  { id: 'ai', label: 'AI 协作' },
  { id: 'prd', label: 'PRD 方法' },
  { id: 'pool', label: '需求池' },
  { id: 'product', label: '产品更新' },
]

const featuredPoints = [
  '为何 v0.1 选择人工开通订阅而非支付网关',
  'workspace / pool API 按 user_id 隔离的设计',
  '用户工作台与管理后台的职责划分',
  '竞品与原型模块的 v0.2 迁移计划',
]

const posts = [
  { id: 'p1', cat: 'prd', catLabel: 'PRD 方法', catColor: 'var(--primary-600)', coverBg: 'linear-gradient(135deg, #60a5fa, #a855f7)', emoji: '📋', title: '写好 PRD 验收标准的 5 个检查点', excerpt: '验收标准不清晰是研发返工的主要原因之一。本文给出可直接套用的检查清单……', author: '林晓雯', readTime: '6 分钟阅读', date: '2026-05-10', avatarBg: 'linear-gradient(135deg,#34d399,#059669)', authorInitial: '林', body: `<p>清晰的验收标准让研发与测试对齐「完成」的定义。</p><h2>检查点一：可测试</h2><p>每条标准应能通过操作或数据验证，避免「体验更好」这类模糊表述。</p><h2>检查点二：与需求池条目关联</h2><p>PRD 中的功能点应在需求池中有对应条目与优先级。</p>` },
  { id: 'p2', cat: 'ai', catLabel: 'AI 协作', catColor: 'var(--accent-600)', coverBg: 'linear-gradient(135deg, #34d399, #0ea5e9)', emoji: '🤖', title: '用 AI 生成用户故事：3 个 Prompt 模板', excerpt: '在 PRD 定稿前，用 AI 快速产出用户故事草稿，再由产品经理校对业务逻辑……', author: '赵明', readTime: '5 分钟阅读', date: '2026-05-05', avatarBg: 'linear-gradient(135deg,#a78bfa,#ec4899)', authorInitial: '赵', body: `<p>AI 适合承担「初稿」工作，产品经理负责价值判断与取舍。</p><h2>模板示例</h2><p><code>根据以下功能描述 [插入]，生成 3 条用户故事，格式为：作为…我希望…以便…</code></p>` },
  { id: 'p3', cat: 'pool', catLabel: '需求池', catColor: '#ea580c', coverBg: 'linear-gradient(135deg, #fb923c, #ef4444)', emoji: '📥', title: '需求池排期：如何平衡业务诉求与技术债', excerpt: '需求池不是「愿望清单」，需要透明的优先级规则与状态流转……', author: '周婷', readTime: '8 分钟阅读', date: '2026-04-28', avatarBg: 'linear-gradient(135deg,#fb923c,#ef4444)', authorInitial: '周', body: `<p>建议采用 P0/P1/P2 与「收集中→评审中→开发中→已上线」状态，避免口头需求插队。</p>` },
  { id: 'p4', cat: 'product', catLabel: '产品更新', catColor: '#7c3aed', coverBg: 'linear-gradient(135deg, #a78bfa, #ec4899)', emoji: '🚀', title: 'v0.1 发布：订阅 MVP 与工作台上线', excerpt: '官网注册、管理端人工开通、用户端 Dashboard 与需求文档已可用……', author: '产品团队', readTime: '4 分钟阅读', date: '2026-05-21', avatarBg: 'linear-gradient(135deg,#2563eb,#0ea5e9)', authorInitial: '产', body: `<p>产品经理 AI 工作台 v0.1 聚焦订阅可控与文档协作，竞品/原型将在 v0.2 迁移。</p>` },
  { id: 'p5', cat: 'prd', catLabel: 'PRD 方法', catColor: 'var(--primary-600)', coverBg: 'linear-gradient(135deg, #38bdf8, #2563eb)', emoji: '🎯', title: '评审会前：PRD 自检清单', excerpt: '减少评审会上「再补一页」的情况，会前 15 分钟完成自检……', author: '何磊', readTime: '7 分钟阅读', date: '2026-04-15', avatarBg: 'linear-gradient(135deg,#38bdf8,#2563eb)', authorInitial: '何', body: `<p>自检包含：背景与目标、范围边界、非功能需求、风险与依赖、验收标准。</p>` },
  { id: 'p6', cat: 'ai', catLabel: 'AI 协作', catColor: 'var(--accent-600)', coverBg: 'linear-gradient(135deg, #fbbf24, #f97316)', emoji: '💡', title: 'AI 辅助需求完整性检查能发现什么？', excerpt: '从「缺少异常流程」到「未定义权限」，AI 可提示常见遗漏点……', author: '产品团队', readTime: '6 分钟阅读', date: '2026-04-01', avatarBg: 'linear-gradient(135deg,#60a5fa,#2563eb)', authorInitial: '产', body: `<p>完整性检查不能替代业务判断，但可显著减少低级遗漏。</p>` },
]

const featuredPost = {
  id: 'featured', cat: 'product', catLabel: '产品实践', catColor: 'var(--accent-600)',
  title: '从 Demo 到订阅 SaaS：产品经理工作流产品化笔记',
  author: '产品团队', readTime: '10 分钟阅读', date: '2026-05-21',
  avatarBg: 'linear-gradient(135deg,#60a5fa,#2563eb)', authorInitial: '产',
  body: `<p>「产品经理工作流」Demo 验证了需求文档、需求池等核心流程。产品化时我们选择：Go 后端 + JWT、人工开通订阅、Vue 用户工作台 v0.1 先做文档与 Dashboard。</p><h2>订阅域</h2><p>subscription_plans 与 subscriptions 表，管理端 grant/revoke，用户端 RequireActiveSubscription 中间件。</p><h2>数据隔离</h2><p>workspace/pool 按 user_id 存 JSON，避免多租户混用。</p><h2>下一步</h2><p>v0.2 迁移竞品分析与原型预览，再考虑支付与团队租户。</p>`,
}

const filteredPosts = computed(() => {
  if (activeCat.value === 'all') return posts
  return posts.filter(p => p.cat === activeCat.value)
})

const currentPostData = computed(() => {
  if (!currentPost.value) return null
  if (currentPost.value === 'featured') return featuredPost
  return posts.find(p => p.id === currentPost.value)
})

function openPost(id: string) {
  currentPost.value = id
  window.scrollTo(0, 0)
}

watch(activeCat, () => {
  currentPost.value = null
})
</script>

<style scoped>
.blog-hero { position: relative; overflow: hidden; }
.blog-hero-dots { position: absolute; inset: 0; opacity: .1; background-image: radial-gradient(circle, #fff 1px, transparent 1px); background-size: 50px 50px; }

/* Featured */
.featured-card {
  display: grid; grid-template-columns: 1fr 1fr;
  background: #fff; border: 1px solid var(--gray-100); border-radius: 24px;
  overflow: hidden; cursor: pointer; margin-top: -32px;
  box-shadow: var(--shadow-md);
  transition: transform .2s, box-shadow .2s;
}
.featured-card:hover { transform: translateY(-4px); box-shadow: var(--shadow-xl); }
.featured-left { padding: 40px; display: flex; flex-direction: column; justify-content: space-between; min-height: 280px; }
.featured-badge { display: inline-block; background: var(--accent-500); color: #fff; font-size: 12px; font-weight: 700; padding: 4px 12px; border-radius: 99px; width: fit-content; margin-bottom: 16px; }
.featured-meta { font-size: 12px; color: rgba(255,255,255,.6); margin-bottom: 10px; }
.featured-title { font-size: clamp(18px, 2vw, 22px); font-weight: 800; color: #fff; line-height: 1.35; margin-bottom: 12px; }
.featured-desc { font-size: 13.5px; color: rgba(255,255,255,.7); line-height: 1.65; }
.featured-author { display: flex; align-items: center; gap: 8px; font-size: 13px; color: rgba(255,255,255,.6); margin-top: 20px; }
.author-avatar-sm { width: 28px; height: 28px; border-radius: 50%; background: rgba(255,255,255,.2); display: flex; align-items: center; justify-content: center; font-size: 11px; font-weight: 800; color: #fff; }
.featured-right { padding: 40px; display: flex; flex-direction: column; justify-content: center; }
.key-points { list-style: none; display: flex; flex-direction: column; gap: 12px; }
.key-points li { display: flex; align-items: flex-start; gap: 8px; font-size: 14px; color: var(--gray-600); line-height: 1.5; }
.point-arrow { color: var(--primary-500); flex-shrink: 0; margin-top: 2px; }
.read-more { margin-top: 24px; font-size: 14px; color: var(--primary-600); font-weight: 600; }

/* Blog grid */
.blog-cats { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 32px; }
.blog-cat-btn { padding: 8px 20px; border-radius: 99px; font-size: 14px; font-weight: 600; border: none; cursor: pointer; background: var(--gray-100); color: var(--gray-600); transition: all .18s; }
.blog-cat-btn:hover { background: var(--gray-200); }
.blog-cat-btn.active { background: var(--primary-600); color: #fff; }

.blog-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 28px; margin-bottom: 48px; }
.blog-card { background: #fff; border: 1px solid var(--gray-100); border-radius: 20px; overflow: hidden; cursor: pointer; transition: transform .2s, box-shadow .2s; }
.blog-card:hover { transform: translateY(-4px); box-shadow: var(--shadow-lg); }
.blog-card-cover { height: 160px; display: flex; align-items: center; justify-content: center; }
.blog-card-body { padding: 24px; }
.blog-cat-tag { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; }
.blog-card-title { font-size: 16px; font-weight: 700; color: var(--gray-900); margin: 8px 0 10px; line-height: 1.4; }
.blog-card-excerpt { font-size: 13.5px; color: var(--gray-500); line-height: 1.65; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.blog-card-footer { display: flex; justify-content: space-between; margin-top: 16px; font-size: 12px; color: var(--gray-400); }

.pagination { display: flex; align-items: center; justify-content: center; gap: 6px; padding-bottom: 80px; }
.page-btn { width: 36px; height: 36px; border-radius: 10px; border: 1.5px solid var(--gray-200); background: #fff; font-size: 14px; color: var(--gray-600); cursor: pointer; transition: all .15s; }
.page-btn:hover { border-color: var(--primary-300); color: var(--primary-600); }
.page-btn.active { background: var(--primary-600); border-color: var(--primary-600); color: #fff; }

/* Post detail */
.post-detail { padding: 120px 0 80px; }
.back-btn { display: flex; align-items: center; gap: 6px; font-size: 14px; color: var(--gray-500); background: none; border: none; cursor: pointer; padding: 0; margin-bottom: 40px; transition: color .15s; }
.back-btn:hover { color: var(--primary-600); }

.post-wrap { max-width: 720px; margin: 0 auto; }
.post-cat-label { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; }
.post-title { font-size: clamp(26px, 3vw, 40px); font-weight: 900; color: var(--gray-900); line-height: 1.15; letter-spacing: -.025em; margin-top: 10px; margin-bottom: 20px; }
.post-meta-row { display: flex; align-items: center; gap: 20px; font-size: 13.5px; color: var(--gray-400); margin-bottom: 40px; padding-bottom: 40px; border-bottom: 1px solid var(--gray-100); }
.post-author-chip { display: flex; align-items: center; gap: 8px; }
.author-avatar { width: 32px; height: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 13px; font-weight: 800; color: #fff; }
.post-body { font-size: 16px; color: var(--gray-700); line-height: 1.8; }
.post-body :deep(h2) { font-size: 22px; font-weight: 700; color: var(--gray-900); margin-top: 40px; margin-bottom: 16px; }
.post-body :deep(p) { margin-bottom: 16px; }
.post-body :deep(ul) { padding-left: 24px; margin-bottom: 16px; }
.post-body :deep(li) { margin-bottom: 8px; }
.post-body :deep(blockquote) { border-left: 4px solid var(--primary-500); padding-left: 20px; color: var(--gray-500); font-style: italic; margin: 24px 0; }
.post-body :deep(code) { background: var(--gray-100); padding: 2px 8px; border-radius: 6px; font-size: 14px; color: var(--primary-700); }

.post-cta { border-radius: 20px; padding: 40px; text-align: center; margin-top: 64px; }

@media (max-width: 1024px) {
  .featured-card { grid-template-columns: 1fr; }
  .blog-grid { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 768px) {
  .blog-grid { grid-template-columns: 1fr; }
  .post-meta-row { flex-wrap: wrap; gap: 10px; }
}
</style>
