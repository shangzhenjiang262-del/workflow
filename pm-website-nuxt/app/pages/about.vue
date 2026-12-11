<template>
  <div>
    <section class="about-hero grad-hero">
      <div class="hero-dots-bg"></div>
      <div class="container" style="position:relative;z-index:2;padding-top:140px;padding-bottom:80px;text-align:center;">
        <h1 class="hero-title">我们相信，每一份<br>产品需求都值得被认真对待</h1>
        <p class="hero-sub">产品经理 AI 工作台源于对「产品经理工作流」Demo 的验证与产品化：把分散在文档、表格与聊天里的需求，收敛到可订阅的 AI 原生协作平台。</p>
      </div>
    </section>

    <section class="section-pad">
      <div class="container">
        <div class="mission-grid">
          <div>
            <div class="overline">我们的使命</div>
            <h2 class="h2" style="color:var(--gray-900);margin-top:12px;margin-bottom:20px;">让产品经理专注「想清楚需求」</h2>
            <p class="body-lg" style="margin-bottom:16px;">工具碎片化会让 PRD、需求池与评审信息不同步。我们希望用一站式工作台减少上下文切换。</p>
            <p class="body-lg" style="margin-bottom:16px;">产品哲学是：<strong style="color:var(--gray-800)">AI 负责繁琐，人负责判断</strong>。AI 辅助撰写与检查，产品经理把控业务价值与优先级。</p>
            <p class="body-lg">v0.1 已支持订阅开通、需求文档与需求池；竞品分析与原型预览将在后续版本完整迁移。</p>
          </div>
          <div class="stats-grid">
            <div v-for="s in missionStats" :key="s.label" class="stat-card" :style="{ background: s.bg }">
              <div class="stat-num" :style="{ color: s.color }">{{ s.value }}</div>
              <div class="stat-label">{{ s.label }}</div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section-pad" style="background:var(--gray-50);">
      <div class="container">
        <div class="section-header reveal">
          <div class="overline">我们的价值观</div>
          <h2 class="h2" style="color:var(--gray-900);margin-top:12px;">驱动我们前进的信念</h2>
        </div>
        <div class="values-grid">
          <div v-for="v in values" :key="v.title" class="value-card reveal">
            <div class="value-emoji">{{ v.emoji }}</div>
            <h3 class="value-title">{{ v.title }}</h3>
            <p class="value-desc">{{ v.desc }}</p>
          </div>
        </div>
      </div>
    </section>

    <section class="section-pad">
      <div class="container">
        <div class="section-header reveal">
          <div class="overline">发展历程</div>
          <h2 class="h2" style="color:var(--gray-900);margin-top:12px;">我们走过的路</h2>
        </div>
        <div class="timeline">
          <div v-for="(item, i) in timeline" :key="item.date" class="timeline-item reveal" :class="`delay-${(i % 3) + 1}`">
            <div class="timeline-dot" :class="{ current: item.current }"></div>
            <div class="timeline-content">
              <div class="timeline-date" :class="{ 'timeline-date-current': item.current }">{{ item.date }}</div>
              <h3 class="timeline-title">{{ item.title }}</h3>
              <p class="timeline-desc">{{ item.desc }}</p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section-pad" style="background:var(--gray-50);">
      <div class="container">
        <div class="section-header reveal">
          <div class="overline">核心团队</div>
          <h2 class="h2" style="color:var(--gray-900);margin-top:12px;">认识我们</h2>
        </div>
        <div class="team-grid">
          <div v-for="member in team" :key="member.name" class="team-card reveal">
            <div class="team-avatar" :style="{ background: member.avatarBg }">{{ member.initial }}</div>
            <div class="team-name">{{ member.name }}</div>
            <div class="team-role">{{ member.role }}</div>
            <div class="team-prev">{{ member.prev }}</div>
          </div>
        </div>
      </div>
    </section>

    <section class="about-cta-section">
      <div class="container">
        <div class="about-cta-inner">
          <div class="about-cta-bg"></div>
          <div style="position:relative;z-index:2;text-align:center;">
            <h2 class="h2" style="color:#fff;margin-bottom:12px;">加入产品团队的协作升级</h2>
            <p style="color:rgba(255,255,255,.65);font-size:17px;margin-bottom:32px;">免费注册，管理员开通订阅后即可使用需求文档与需求池。</p>
            <div style="display:flex;flex-wrap:wrap;justify-content:center;gap:12px;">
              <NuxtLink to="/register" class="btn btn-white">立即免费注册</NuxtLink>
              <a href="mailto:support@pm-workbench.com" class="btn btn-ghost-white">联系运营开通</a>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
useHead({ title: '关于我们 — 产品经理 AI 工作台' })

const missionStats = [
  { value: 'PRD', label: '需求文档', bg: 'var(--primary-50)', color: 'var(--primary-700)' },
  { value: 'Pool', label: '需求池', bg: 'var(--accent-50)', color: 'var(--accent-600)' },
  { value: 'AI', label: '协作增强', bg: '#f5f3ff', color: '#7c3aed' },
  { value: 'SaaS', label: '订阅制', bg: '#fff7ed', color: '#ea580c' },
]

const values = [
  { emoji: '📋', title: '以需求质量为核心', desc: '衡量成功的标准：PRD 是否清晰、需求池是否可追溯、评审是否高效。' },
  { emoji: '🔒', title: '数据隔离与可信', desc: '按用户隔离存储，订阅权限可控，对数据使用保持透明。' },
  { emoji: '⚡', title: '小步快跑迭代', desc: '先交付 v0.1 订阅 MVP，再逐步迁移竞品、原型等 Demo 能力。' },
]

const timeline = [
  { date: '2025 年', title: '产品经理工作流 Demo', desc: '验证需求文档、需求池、竞品与原型批注等核心流程。', current: false },
  { date: '2026 Q1', title: '脚手架与 Go 后端', desc: '基于 fullstack-dev-workflow 初始化官网、管理端、用户端与订阅 API。', current: false },
  { date: '2026 Q2', title: 'v0.1 订阅 MVP', desc: '人工开通订阅、用户工作台 Dashboard + 需求文档、官网获客链路打通。', current: true },
]

const team = [
  { name: '产品负责人', role: '产品规划 & 需求', prev: '10+ 年 B 端产品经验', initial: '产', avatarBg: 'linear-gradient(135deg, #60a5fa, var(--primary-600))' },
  { name: '技术负责人', role: '架构 & 后端', prev: 'Go / Vue 全栈', initial: '技', avatarBg: 'linear-gradient(135deg, #34d399, var(--accent-600))' },
  { name: '体验设计', role: 'UI & 原型', prev: '工作台与官网体验', initial: '设', avatarBg: 'linear-gradient(135deg, #a78bfa, #ec4899)' },
  { name: '运营支持', role: '订阅开通 & 客户', prev: '人工 grant 与套餐管理', initial: '运', avatarBg: 'linear-gradient(135deg, #fb923c, #ef4444)' },
]

onMounted(() => {
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('visible'); observer.unobserve(entry.target) }
    })
  }, { threshold: 0.1, rootMargin: '0px 0px -48px 0px' })
  document.querySelectorAll('.reveal').forEach(el => observer.observe(el))
})
</script>

<style scoped>
.about-hero { position: relative; overflow: hidden; }
.hero-dots-bg { position: absolute; inset: 0; opacity: .1; background-image: radial-gradient(circle at 30% 40%, #fff 1px, transparent 1px); background-size: 50px 50px; }
.hero-title { font-size: clamp(32px, 4vw, 52px); font-weight: 900; color: #fff; line-height: 1.12; letter-spacing: -.03em; margin-bottom: 20px; }
.hero-sub { font-size: clamp(17px, 2vw, 20px); color: rgba(255,255,255,.7); line-height: 1.7; max-width: 640px; margin: 0 auto; }
.section-pad { padding: 96px 0; }
.mission-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 64px; align-items: center; }
.stats-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
.stat-card { border-radius: 20px; padding: 28px; text-align: center; }
.stat-num { font-size: 36px; font-weight: 900; line-height: 1; margin-bottom: 8px; letter-spacing: -.03em; }
.stat-label { font-size: 13.5px; color: var(--gray-500); }
.values-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; }
.value-card { background: #fff; border: 1px solid var(--gray-200); border-radius: 20px; padding: 32px; transition: transform .2s, box-shadow .2s; }
.value-card:hover { transform: translateY(-4px); box-shadow: var(--shadow-lg); }
.value-emoji { font-size: 36px; margin-bottom: 16px; }
.value-title { font-size: 18px; font-weight: 700; color: var(--gray-900); margin-bottom: 10px; }
.value-desc { font-size: 14px; color: var(--gray-500); line-height: 1.7; }
.timeline { max-width: 680px; margin: 0 auto; border-left: 2px solid var(--primary-100); padding-left: 40px; }
.timeline-item { position: relative; margin-bottom: 40px; }
.timeline-dot { position: absolute; left: -49px; top: 4px; width: 14px; height: 14px; border-radius: 50%; background: var(--primary-600); border: 3px solid #fff; box-shadow: 0 0 0 3px var(--primary-100); }
.timeline-dot.current { background: var(--accent-500); box-shadow: 0 0 0 3px var(--accent-50); }
.timeline-date { font-size: 12px; font-weight: 700; color: var(--primary-500); margin-bottom: 6px; text-transform: uppercase; letter-spacing: .06em; }
.timeline-date-current { color: var(--accent-600); }
.timeline-title { font-size: 17px; font-weight: 700; color: var(--gray-900); margin-bottom: 8px; }
.timeline-desc { font-size: 14px; color: var(--gray-500); line-height: 1.7; }
.team-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 24px; }
.team-card { text-align: center; padding: 24px 16px; background: #fff; border: 1px solid var(--gray-100); border-radius: 20px; }
.team-avatar { width: 80px; height: 80px; border-radius: 20px; display: flex; align-items: center; justify-content: center; font-size: 28px; font-weight: 900; color: #fff; margin: 0 auto 16px; }
.team-name { font-size: 16px; font-weight: 700; color: var(--gray-900); margin-bottom: 4px; }
.team-role { font-size: 13px; color: var(--gray-500); margin-bottom: 6px; }
.team-prev { font-size: 12.5px; color: var(--gray-400); line-height: 1.5; }
.about-cta-section { padding: 80px 0; }
.about-cta-inner { position: relative; overflow: hidden; background: linear-gradient(135deg, var(--primary-900), var(--primary-700)); border-radius: 28px; padding: 72px; }
.about-cta-bg { position: absolute; inset: 0; background-image: radial-gradient(circle at 80% 20%, rgba(255,255,255,.06) 1px, transparent 1px); background-size: 40px 40px; }
@media (max-width: 1024px) {
  .mission-grid { grid-template-columns: 1fr; gap: 40px; }
  .team-grid { grid-template-columns: repeat(2, 1fr); }
}
@media (max-width: 768px) {
  .values-grid { grid-template-columns: 1fr; }
}
</style>
