<template>
  <div>
    <!-- ====== HERO ====== -->
    <section class="hero">
      <div class="hero-bg"></div>
      <div class="hero-grid"></div>
      <div class="hero-orb hero-orb-1"></div>
      <div class="hero-orb hero-orb-2 float"></div>
      <div class="hero-orb hero-orb-3 float" style="animation-direction:reverse;animation-duration:8s;"></div>

      <div class="hero-inner">
        <!-- Announcement -->
        <div class="hero-announcement anim-fade-in">
          <span class="hero-announcement-badge">NEW</span>
          产品经理 AI 工作台 v0.1 — 订阅制 SaaS 已上线
          <span class="hero-announcement-arrow">→</span>
        </div>

        <!-- Headline -->
        <h1 class="hero-headline anim-fade-up delay-1">
          产品经理的
          <span class="line-accent grad-text">AI 原生工作台</span>
        </h1>

        <p class="hero-sub anim-fade-up delay-2">
          将 <strong>需求文档、产品线、迭代、需求池、知识库</strong> 与原型协作整合为一体，
          帮助产品团队<strong>沉淀 PRD、对齐评审、加速交付</strong>。
        </p>

        <!-- CTAs -->
        <div class="hero-actions anim-fade-up delay-3">
          <NuxtLink to="/register" class="btn btn-white">
            <svg width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polyline points="13 17 18 12 13 7"/><polyline points="6 17 11 12 6 7"/></svg>
            免费注册
          </NuxtLink>
          <a href="#demo" class="btn btn-ghost-white">
            <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
            观看产品演示
          </a>
        </div>
        <p class="hero-trust anim-fade-up delay-3">
          <span>免费注册</span> · <span>人工开通订阅</span> · <span>数据按用户隔离</span>
        </p>

        <!-- Stats -->
        <div class="hero-stats anim-fade-up delay-4">
          <div class="hero-stat">
            <div class="hero-stat-num"><span>PRD</span></div>
            <div class="hero-stat-label">需求文档协作</div>
          </div>
          <div class="hero-stat hero-stat-border">
            <div class="hero-stat-num"><span>Pool</span></div>
            <div class="hero-stat-label">需求池排期</div>
          </div>
          <div class="hero-stat hero-stat-border-right">
            <div class="hero-stat-num"><span>AI</span></div>
            <div class="hero-stat-label">写作与评审辅助</div>
          </div>
          <div class="hero-stat">
            <div class="hero-stat-num"><span>v0.1</span></div>
            <div class="hero-stat-label">订阅 MVP 已上线</div>
          </div>
        </div>
      </div>

      <!-- Dashboard Mockup -->
      <div class="hero-mockup-wrap anim-fade-up delay-5" id="demo">
        <div class="hero-mockup">
          <div class="mockup-titlebar">
            <div class="mockup-dots">
              <div class="mockup-dot" style="background:#ff5f57;"></div>
              <div class="mockup-dot" style="background:#febc2e;"></div>
              <div class="mockup-dot" style="background:#28c840;"></div>
            </div>
            <div class="mockup-url">pm-workbench.app — 产品工作台</div>
            <div style="width:60px;"></div>
          </div>
          <div class="mockup-body">
            <div class="mockup-sidebar">
              <div class="mockup-logo">
                <div class="mockup-logo-icon">
                  <svg width="14" height="14" fill="none" stroke="white" stroke-width="2" viewBox="0 0 24 24"><path d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0"/></svg>
                </div>
                <div class="mockup-logo-text">PM 工作台</div>
              </div>
              <div v-for="item in sidebarItems" :key="item.label" class="mockup-nav-item" :class="{ active: item.active }">
                <span v-html="item.icon"></span>
                {{ item.label }}
              </div>
            </div>
            <div class="mockup-main">
              <div class="mockup-header">
                <div class="mockup-title">产品工作台</div>
                <div class="mockup-date">本周 · 需求概览</div>
              </div>
              <div class="mockup-stats">
                <div v-for="stat in mockupStats" :key="stat.label" class="mockup-stat-card">
                  <div class="mockup-stat-label">{{ stat.label }}</div>
                  <div class="mockup-stat-value">{{ stat.value }}</div>
                  <div class="mockup-stat-trend" :style="{ color: stat.trendColor }">{{ stat.trend }}</div>
                </div>
              </div>
              <div class="mockup-charts">
                <div class="mockup-entry-list">
                  <div v-for="entry in entryCards" :key="entry.title" class="mockup-entry-card" :class="`mockup-entry-card--${entry.tone}`">
                    <div class="mockup-entry-card__icon" v-html="entry.icon"></div>
                    <div class="mockup-entry-card__body">
                      <div class="mockup-entry-card__title">{{ entry.title }}</div>
                      <div class="mockup-entry-card__text">{{ entry.text }}</div>
                    </div>
                    <span class="mockup-entry-card__arrow">→</span>
                  </div>
                </div>
                <div class="mockup-iter-panel">
                  <div class="mockup-iter-panel__head">
                    <span class="mockup-iter-panel__title">进行中的迭代</span>
                    <span class="mockup-iter-panel__hint">设计中 / 排期中 / 开发中 / 测试中</span>
                  </div>
                  <div class="mockup-iter-list">
                    <div v-for="(it, idx) in mockupIterations" :key="it.name" class="mockup-iter-col" :class="`mockup-iter-col--${it.statusKey}`">
                      <div class="mockup-iter-col__head">
                        <span class="mockup-iter-col__name">{{ it.name }}</span>
                        <span class="mockup-iter-col__tag">{{ it.status }}</span>
                      </div>
                      <div v-for="doc in it.docs" :key="doc.title" class="mockup-iter-doc">
                        <div class="mockup-iter-doc__title">{{ doc.title }}</div>
                        <div class="mockup-iter-doc__meta">
                          <span>{{ doc.line }}</span>
                          <span class="mockup-iter-doc__status" :class="`mockup-iter-doc__status--${doc.statusKey}`">{{ doc.status }}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== LOGO TICKER ====== -->
    <div class="logos-section">
      <div class="logos-label">面向互联网与软件团队的产品协作</div>
      <div class="logos-ticker-wrap">
        <div class="logos-ticker">
          <div v-for="logo in [...logos, ...logos]" :key="Math.random()" class="logo-item">{{ logo }}</div>
        </div>
      </div>
    </div>

    <!-- ====== FEATURES ====== -->
    <section class="features-section">
      <div class="container">
        <div class="section-header reveal">
          <div class="overline">核心功能</div>
          <h2 class="h2" style="color:var(--gray-900)">一站式需求协作，加速产品交付</h2>
          <p class="lead" style="margin-top:14px">从 PRD 撰写到需求池排期，产品经理 AI 工作台覆盖需求全生命周期，让文档、评审与对齐更高效。</p>
        </div>

        <div class="features-grid">
          <div v-for="(feat, i) in features" :key="feat.title" class="feature-card reveal" :class="`delay-${(i % 3) + 1}`">
            <div class="feature-icon" :style="{ background: feat.iconBg }">
              <span v-html="feat.iconSvg"></span>
            </div>
            <h3 class="feature-title">{{ feat.title }}</h3>
            <p class="feature-desc">{{ feat.desc }}</p>
            <ul class="feature-list">
              <li v-for="item in feat.items" :key="item">
                <span class="feature-check">
                  <svg width="10" height="10" fill="none" stroke="var(--accent-600)" stroke-width="2.5" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>
                </span>
                {{ item }}
              </li>
            </ul>
          </div>
        </div>

        <!-- Feature Highlight -->
        <div class="feature-highlight reveal">
          <div class="feature-highlight-visual">
            <div style="padding:24px;">
              <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:rgba(255,255,255,.3);margin-bottom:16px;">AI 需求助手</div>
              <div style="background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.1);border-radius:12px;padding:16px;margin-bottom:10px;">
                <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px;">
                  <div style="width:8px;height:8px;border-radius:50%;background:var(--accent-400);" class="pulse"></div>
                  <span style="font-size:12px;color:rgba(255,255,255,.5);">AI 建议 · 基于 PRD 与评审记录</span>
                </div>
                <div style="font-size:14px;color:rgba(255,255,255,.85);line-height:1.65;">「动态不限量优化」PRD 缺少验收标准，建议补充 3 条可测试条目，并同步更新需求池优先级 <span style="color:var(--accent-400);font-weight:700;">P0</span></div>
              </div>
              <div style="display:flex;gap:8px;">
                <div style="flex:1;background:var(--primary-600);border-radius:8px;padding:10px 14px;font-size:13px;font-weight:600;color:#fff;text-align:center;cursor:pointer;">生成用户故事草稿</div>
                <div style="background:rgba(255,255,255,.08);border-radius:8px;padding:10px 14px;font-size:13px;color:rgba(255,255,255,.5);cursor:pointer;">插入 PRD</div>
              </div>
              <div style="margin-top:14px;">
                <div style="background:rgba(255,255,255,.04);border-radius:8px;padding:10px 14px;font-size:13px;color:rgba(255,255,255,.5);">本周还有 5 条需求待评审对齐 →</div>
              </div>
            </div>
          </div>
          <div class="feature-highlight-inner">
            <div class="overline">AI 驱动</div>
            <h3 class="h3" style="color:var(--gray-900);margin-bottom:14px;">让 AI 成为产品经理的写作与评审搭档</h3>
            <p class="body" style="margin-bottom:24px;">工作台内置 AI 能力可辅助撰写 PRD、提炼用户故事、检查需求完整性，并把结论同步到需求池，减少重复沟通与文档返工。</p>
            <div class="feature-tag-group">
              <div v-for="tag in aiTags" :key="tag.label" class="feature-tag">
                <span class="feature-tag-dot" :style="{ background: tag.color }"></span>
                {{ tag.label }}
              </div>
            </div>
            <NuxtLink to="/register" class="btn btn-primary">
              <svg width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polyline points="13 17 18 12 13 7"/><polyline points="6 17 11 12 6 7"/></svg>
              体验 AI 需求助手
            </NuxtLink>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== STATUS FLOW ====== -->
    <section class="status-flow-section">
      <div class="container">
        <div class="section-header reveal">
          <div class="overline">状态联动</div>
          <h2 class="h2" style="color:var(--gray-900)">三类对象、四条联动规则</h2>
          <p class="lead" style="margin-top:14px">需求、需求文档、迭代各有自己的状态机；关联关系或状态推进发生时半自动级联（弹确认后入库），避免漏改与不一致。</p>
        </div>

        <!-- 三条 swimlane -->
        <div class="flow-board reveal">
          <div class="flow-lane flow-lane--req">
            <div class="flow-lane__head">
              <span class="flow-lane__badge">需求</span>
              <span class="flow-lane__hint">9 个状态 · 终态：已上线 / 已拒绝 / 其他方式已解决</span>
            </div>
            <div class="flow-pills">
              <span class="flow-pill" data-tone="gray">已接受</span>
              <span class="flow-arrow">→</span>
              <span class="flow-pill" data-tone="gray">规划中</span>
              <span class="flow-arrow">→</span>
              <span class="flow-pill" data-tone="indigo">已纳入需求版本规划</span>
              <span class="flow-arrow">→</span>
              <span class="flow-pill" data-tone="purple">需求设计中</span>
              <span class="flow-arrow">→</span>
              <span class="flow-pill" data-tone="orange">进入开发</span>
              <span class="flow-arrow">→</span>
              <span class="flow-pill" data-tone="green">已上线</span>
            </div>
            <div class="flow-pills flow-pills--side">
              <span class="flow-pills__label">旁路：</span>
              <span class="flow-pill flow-pill--sm" data-tone="amber">暂时挂起</span>
              <span class="flow-pill flow-pill--sm" data-tone="slate">其他方式已解决</span>
              <span class="flow-pill flow-pill--sm" data-tone="red">已拒绝</span>
            </div>
          </div>

          <div class="flow-lane flow-lane--doc">
            <div class="flow-lane__head">
              <span class="flow-lane__badge">需求文档</span>
              <span class="flow-lane__hint">仅 草稿 → 已完成 可手切，单向；已上线 由迭代级联触发</span>
            </div>
            <div class="flow-pills">
              <span class="flow-pill" data-tone="gray">草稿</span>
              <span class="flow-arrow">→</span>
              <span class="flow-pill" data-tone="purple">已完成</span>
              <span class="flow-arrow flow-arrow--cascade">⇢</span>
              <span class="flow-pill" data-tone="green">已上线</span>
            </div>
          </div>

          <div class="flow-lane flow-lane--iter">
            <div class="flow-lane__head">
              <span class="flow-lane__badge">迭代</span>
              <span class="flow-lane__hint">线性推进 · 已上线为终态</span>
            </div>
            <div class="flow-pills">
              <span class="flow-pill" data-tone="gray">规划中</span>
              <span class="flow-arrow">→</span>
              <span class="flow-pill" data-tone="indigo">设计中</span>
              <span class="flow-arrow">→</span>
              <span class="flow-pill" data-tone="orange">开发中</span>
              <span class="flow-arrow">→</span>
              <span class="flow-pill" data-tone="green">已上线</span>
            </div>
          </div>
        </div>

        <!-- 4 条联动规则 -->
        <div class="flow-rules reveal">
          <div class="flow-rule" v-for="rule in linkageRules" :key="rule.num">
            <div class="flow-rule__num" :style="{ background: rule.color }">{{ rule.num }}</div>
            <div class="flow-rule__body">
              <div class="flow-rule__trigger">
                <span class="flow-rule__label">触发</span>
                <span class="flow-rule__title">{{ rule.trigger }}</span>
              </div>
              <div class="flow-rule__detail">
                <template v-for="(seg, i) in rule.chain" :key="i">
                  <span v-if="seg.type === 'chip'" class="flow-chip" :data-tone="seg.tone || 'gray'">{{ seg.text }}</span>
                  <span v-else class="flow-rule__arrow">⟶</span>
                </template>
              </div>
            </div>
          </div>
        </div>

        <!-- 底部说明 -->
        <div class="flow-footnote reveal">
          <span class="flow-footnote__icon">
            <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
          </span>
          所有联动均为<b>半自动</b>：先弹出"将被影响"清单，确认后再入库；终态/挂起需求会被自动拦截，不会被加入新文档。
        </div>
      </div>
    </section>

    <!-- ====== INTEGRATIONS ====== -->
    <section class="integrations-section">
      <div class="integrations-bg"></div>
      <div class="container integrations-inner">
        <div class="section-header reveal" style="margin-bottom:0;">
          <div class="overline" style="color:var(--accent-400);">生态集成</div>
          <h2 class="h2" style="color:#fff;margin-bottom:12px;">与您现有工具无缝协作</h2>
          <p class="lead" style="color:rgba(255,255,255,.5);max-width:520px;margin:0 auto;">对接常见研发与设计工具，让需求文档、原型与排期信息保持同步（陆续开放）。</p>
        </div>
        <div class="integrations-grid reveal">
          <div v-for="int in integrations" :key="int.name" class="integration-card" :class="{ dashed: int.dashed }">
            <div class="integration-icon" :style="{ background: int.bg }">{{ int.emoji }}</div>
            <div class="integration-name" :style="int.dashed ? { color: 'rgba(255,255,255,.25)' } : {}">{{ int.name }}</div>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== TESTIMONIALS ====== -->
    <section class="testimonials-section">
      <div class="container">
        <div class="section-header reveal">
          <div class="overline">用户反馈</div>
          <h2 class="h2" style="color:var(--gray-900);">产品团队的共同选择</h2>
        </div>
        <div class="testimonials-grid">
          <!-- Featured -->
          <div class="testimonial-featured reveal">
            <div>
              <p class="testimonial-featured-quote">接入产品经理 AI 工作台后，PRD 与需求池放在同一处维护，评审对齐时间明显缩短。AI 辅助补全验收标准后，研发返工率也降了不少。</p>
              <div class="testimonial-featured-meta">
                <div class="testimonial-featured-name">林晓雯</div>
                <div class="testimonial-featured-role">产品总监 · 某 SaaS 团队（80 人）</div>
              </div>
            </div>
            <div class="testimonial-featured-stats">
              <div v-for="s in featuredStats" :key="s.label">
                <div class="testimonial-featured-stat-num">{{ s.num }}</div>
                <div class="testimonial-featured-stat-label">{{ s.label }}</div>
              </div>
            </div>
          </div>
          <!-- Cards -->
          <div v-for="(t, i) in testimonials" :key="t.name" class="testimonial-card reveal" :class="`delay-${i + 1}`">
            <div class="stars">
              <span v-for="n in 5" :key="n" class="star">★</span>
            </div>
            <p class="testimonial-quote">{{ t.quote }}</p>
            <div class="testimonial-author">
              <div class="testimonial-avatar" :style="{ background: t.avatarBg }">{{ t.initial }}</div>
              <div>
                <div class="testimonial-name">{{ t.name }}</div>
                <div class="testimonial-role">{{ t.role }}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== PRICING TEASER ====== -->
    <section class="pricing-section">
      <div class="container">
        <div class="section-header reveal">
          <div class="overline">定价方案</div>
          <h2 class="h2" style="color:var(--gray-900);">简单透明，按需选择</h2>
          <p class="lead" style="margin-top:14px;">免费版注册即用；升级版工作台一键申请；专业版联系运营开通。</p>
        </div>

        <div class="pricing-cards">
          <div v-for="(plan, i) in plans" :key="plan.name" class="pricing-card reveal" :class="[`delay-${i + 1}`, { popular: plan.popular }]">
            <div v-if="plan.popular" class="pricing-popular-badge">最受欢迎</div>
            <div class="pricing-plan">{{ plan.tier }}</div>
            <div class="pricing-price-wrap">
              <span v-if="plan.currency" class="pricing-currency">{{ plan.currency }}</span>
              <span class="pricing-price" :style="{ ...(plan.popular ? { color: 'var(--primary-700)' } : {}), ...(/^\d/.test(plan.price) ? {} : { fontSize: '32px' }) }">{{ plan.price }}</span>
              <span v-if="plan.period" class="pricing-period">{{ plan.period }}</span>
            </div>
            <p class="pricing-desc">{{ plan.desc }}</p>
            <div class="pricing-divider"></div>
            <ul class="pricing-features">
              <li v-for="feat in plan.features" :key="feat.text" class="pricing-feature" :class="{ disabled: !feat.enabled }">
                <span class="pricing-feature-check">
                  <svg v-if="feat.enabled" width="9" height="9" fill="none" stroke="var(--accent-600)" stroke-width="2.5" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>
                  <svg v-else width="9" height="9" fill="none" stroke="var(--gray-300)" stroke-width="2.5" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </span>
                {{ feat.text }}
              </li>
            </ul>
            <button class="pricing-btn" :class="plan.popular ? 'pricing-btn-primary' : 'pricing-btn-outline'" @click="onPricingCta(plan)">
              {{ plan.cta }}
            </button>
          </div>
        </div>

        <div style="text-align:center;margin-top:32px;">
          <NuxtLink to="/pricing" style="font-size:14px;color:var(--primary-600);font-weight:600;">
            查看完整功能对比 →
          </NuxtLink>
        </div>
      </div>
    </section>

    <!-- ====== CTA ====== -->
    <section class="cta-section">
      <div class="container">
        <div class="cta-inner reveal">
          <div class="cta-bg"></div>
          <div class="cta-grid-overlay"></div>
          <div class="cta-content">
            <div class="cta-badge">
              <span style="width:8px;height:8px;border-radius:50%;background:var(--accent-400);" class="pulse"></span>
              注册即可开始，开通订阅后解锁完整能力
            </div>
            <h2 class="cta-title">准备好升级您的<br>产品需求工作流了吗？</h2>
            <p class="cta-sub">免费注册账户，管理员开通订阅后即可使用需求文档、需求池与 AI 协作能力。</p>
            <div class="cta-actions">
              <NuxtLink to="/register" class="btn btn-white">
                <svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polyline points="13 17 18 12 13 7"/><polyline points="6 17 11 12 6 7"/></svg>
                立即免费开始
              </NuxtLink>
              <NuxtLink to="/pricing" class="btn btn-ghost-white">查看定价方案</NuxtLink>
            </div>
            <div class="cta-trust-row">
              <div v-for="t in trustItems" :key="t.text" class="cta-trust-item">
                <span v-html="t.icon" class="cta-trust-icon"></span>
                {{ t.text }}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
useHead({
  title: '产品经理 AI 工作台 — 需求文档与需求池',
  meta: [{ name: 'description', content: '面向产品经理的订阅制工作台：需求文档、产品线/迭代看板、需求池、知识库与原型预览。' }],
})

// ── Mockup data ──────────────────────────────────────────────────────────────
const sidebarItems = [
  { label: '工作台', active: true, icon: '<svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>' },
  { label: '需求文档', active: false, icon: '<svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>' },
  { label: '产品线', active: false, icon: '<svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>' },
  { label: '迭代管理', active: false, icon: '<svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>' },
  { label: '需求池', active: false, icon: '<svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 6h16M4 10h16M4 14h10M4 18h6"/></svg>' },
  { label: '知识库', active: false, icon: '<svg width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>' },
]
const mockupStats = [
  { label: '需求池总数', value: '86', trend: '全部条目', trendColor: 'var(--accent-400)' },
  { label: '进行中需求数', value: '24', trend: '评审中 + 开发中', trendColor: 'var(--accent-400)' },
  { label: '已上线需求数', value: '10', trend: '累计', trendColor: 'var(--accent-400)' },
  { label: '需求文档草稿数', value: '12', trend: '待补全', trendColor: 'var(--gray-400)' },
]
const entryCards = [
  {
    tone: 'purple',
    title: '需求文档管理',
    text: '按产品线 / 迭代拖卡管理 PRD',
    icon: '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>',
  },
  {
    tone: 'cyan',
    title: '需求管理',
    text: '维护条目状态、优先级、多维筛选',
    icon: '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 6h16M4 10h16M4 14h10M4 18h6"/></svg>',
  },
  {
    tone: 'green',
    title: '知识库管理',
    text: '按产品线归档参考文档与资料',
    icon: '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>',
  },
]

const mockupIterations = [
  {
    name: 'v2.0.3',
    status: '设计中',
    statusKey: 'designing',
    docs: [
      { title: '动态/静态套餐余额续费', line: 'OkeyProxy', status: '草稿', statusKey: 'draft' },
    ],
  },
  {
    name: 'v2.0.25',
    status: '排期中',
    statusKey: 'scheduling',
    docs: [
      { title: '账实相符专项一期', line: 'ipglobal', status: '进行中', statusKey: 'progress' },
    ],
  },
  {
    name: 'v2.0.2',
    status: '开发中',
    statusKey: 'developing',
    docs: [
      { title: '动态不限量优化', line: 'GloryCloud', status: '进行中', statusKey: 'progress' },
      { title: '国内 IP 弱引导跳转', line: 'GloryCloud', status: '待评审', statusKey: 'review' },
    ],
  },
  {
    name: 'v2.0.1',
    status: '测试中',
    statusKey: 'testing',
    docs: [
      { title: '后台功能优化', line: 'GloryCloud', status: '已完成', statusKey: 'progress' },
    ],
  },
]

// ── Logo Ticker ──────────────────────────────────────────────────────────────
const logos = ['ProductLab', 'DevSaaS', '需求工坊', 'PM Studio', '云产品', '智研', '迭代科技', '蓝图', '研效', '创想']

// ── Features ─────────────────────────────────────────────────────────────────
const features = [
  {
    title: '需求文档协作',
    iconBg: 'var(--primary-50)',
    iconSvg: '<svg width="24" height="24" fill="none" stroke="var(--primary-600)" stroke-width="2" viewBox="0 0 24 24"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>',
    desc: '在线编写与维护 PRD、用户故事与验收标准，支持版本沉淀与评审对齐。',
    items: ['Markdown 需求文档编辑', '文档列表与快速检索', '按用户隔离的数据存储'],
  },
  {
    title: '需求池与排期',
    iconBg: 'var(--accent-50)',
    iconSvg: '<svg width="24" height="24" fill="none" stroke="var(--accent-600)" stroke-width="2" viewBox="0 0 24 24"><path d="M4 6h16M4 10h16M4 14h10M4 18h6"/></svg>',
    desc: '统一收集来自业务、客服与研发的需求，按优先级与状态推进，避免需求散落各处。',
    items: ['需求收集与状态流转', '优先级与标签管理', '与 PRD 条目关联'],
  },
  {
    title: 'AI 需求助手',
    iconBg: '#f5f3ff',
    iconSvg: '<svg width="24" height="24" fill="none" stroke="#7c3aed" stroke-width="2" viewBox="0 0 24 24"><path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/></svg>',
    desc: '辅助撰写 PRD 段落、生成用户故事、检查需求完整性，减少重复劳动。',
    items: ['PRD 段落扩写与润色', '用户故事模板生成', '验收标准补全建议'],
  },
  {
    title: '竞品分析入口',
    iconBg: '#fff7ed',
    iconSvg: '<svg width="24" height="24" fill="none" stroke="#ea580c" stroke-width="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35"/></svg>',
    desc: '集中查看竞品信息与对比维度，为需求决策提供依据（v0.2 完整迁移）。',
    items: ['竞品档案与对比视图', '与需求文档关联引用', '团队共享分析结论'],
  },
  {
    title: '原型预览',
    iconBg: '#fce7f3',
    iconSvg: '<svg width="24" height="24" fill="none" stroke="#be185d" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>',
    desc: '在需求评审中直接预览 HTML 原型，支持批注与讨论（陆续开放）。',
    items: ['原型页面嵌入预览', '评审批注与反馈', '与 PRD 章节联动'],
  },
  {
    title: '订阅与权限',
    iconBg: '#f0fdf4',
    iconSvg: '<svg width="24" height="24" fill="none" stroke="#16a34a" stroke-width="2" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    desc: '运营在管理后台人工开通订阅，用户按套餐使用工作台 API，数据按 user_id 隔离。',
    items: ['注册后等待开通', '有效订阅方可访问工作台', 'Go API + JWT 认证'],
  },
]

const aiTags = [
  { label: 'PRD 扩写', color: 'var(--primary-500)' },
  { label: '用户故事', color: 'var(--accent-500)' },
  { label: '验收标准', color: '#7c3aed' },
  { label: '需求完整性', color: '#ea580c' },
  { label: '评审摘要', color: '#be185d' },
]

// ── Status linkage rules ──────────────────────────────────────────────────────
type FlowSeg = { type: 'chip'; text: string; tone?: string } | { type: 'arrow' }
const linkageRules: { num: number; trigger: string; color: string; chain: FlowSeg[] }[] = [
  {
    num: 1,
    color: 'linear-gradient(135deg,#6366f1,#8b5cf6)',
    trigger: '把需求加入文档',
    chain: [
      { type: 'chip', text: '需求 · 已接受 / 规划中', tone: 'gray' },
      { type: 'arrow' },
      { type: 'chip', text: '已纳入需求版本规划', tone: 'indigo' },
    ],
  },
  {
    num: 2,
    color: 'linear-gradient(135deg,#8b5cf6,#a855f7)',
    trigger: '文档 草稿 → 已完成',
    chain: [
      { type: 'chip', text: '关联需求 · 已接受 / 规划中 / 已纳入', tone: 'gray' },
      { type: 'arrow' },
      { type: 'chip', text: '需求设计中', tone: 'purple' },
    ],
  },
  {
    num: 3,
    color: 'linear-gradient(135deg,#f59e0b,#ef4444)',
    trigger: '迭代 切到 开发中',
    chain: [
      { type: 'chip', text: '迭代下文档关联的需求', tone: 'gray' },
      { type: 'arrow' },
      { type: 'chip', text: '进入开发', tone: 'orange' },
    ],
  },
  {
    num: 4,
    color: 'linear-gradient(135deg,#10b981,#22c55e)',
    trigger: '迭代 切到 已上线',
    chain: [
      { type: 'chip', text: '已完成文档', tone: 'gray' },
      { type: 'arrow' },
      { type: 'chip', text: '文档 → 已上线', tone: 'green' },
      { type: 'arrow' },
      { type: 'chip', text: '所有关联文档已上线的需求 → 已上线', tone: 'green' },
    ],
  },
]

// ── Integrations ──────────────────────────────────────────────────────────────
const integrations = [
  { name: 'Figma', emoji: '🎨', bg: 'rgba(162,89,255,.15)' },
  { name: 'Notion', emoji: '📝', bg: 'rgba(55,53,47,.15)' },
  { name: 'Jira', emoji: '📋', bg: 'rgba(0,82,204,.15)' },
  { name: '飞书', emoji: '💬', bg: 'rgba(100,149,237,.15)' },
  { name: '钉钉', emoji: '📱', bg: 'rgba(0,168,107,.15)' },
  { name: '企业微信', emoji: '💼', bg: 'rgba(0,120,212,.15)' },
  { name: 'GitLab', emoji: '🦊', bg: 'rgba(252,109,38,.15)' },
  { name: 'GitHub', emoji: '🐙', bg: 'rgba(36,41,46,.15)' },
  { name: 'Confluence', emoji: '📘', bg: 'rgba(0,82,204,.15)' },
  { name: 'Markdown', emoji: '📄', bg: 'rgba(37,99,235,.15)' },
  { name: 'Open API', emoji: '🔗', bg: 'rgba(16,185,129,.15)' },
  { name: '更多集成', emoji: '➕', bg: 'rgba(255,255,255,.06)', dashed: true },
]

// ── Testimonials ──────────────────────────────────────────────────────────────
const featuredStats = [
  { num: '-30%', label: '评审对齐耗时' },
  { num: '+2x', label: 'PRD 更新频率' },
  { num: '1天', label: '开通即可使用' },
]
const testimonials = [
  { name: '赵明', role: '产品经理 · 某 B2B SaaS', initial: '赵', avatarBg: 'linear-gradient(135deg,var(--accent-500),#0ea5e9)', quote: '需求文档和需求池终于在一个工作台里，不用再在飞书文档和表格之间来回切换。' },
  { name: '周婷', role: '业务分析师 · 创业团队', initial: '周', avatarBg: 'linear-gradient(135deg,#f59e0b,#ef4444)', quote: '注册后运营很快开通了订阅，当天就写完了第一条 PRD，AI 补验收标准很省事。' },
  { name: '何磊', role: '研发负责人 · 产品型团队', initial: '何', avatarBg: 'linear-gradient(135deg,#7c3aed,#db2777)', quote: '研发能直接看到需求池优先级和 PRD 链接，评审会上的扯皮少了很多。' },
]

// ── Pricing ───────────────────────────────────────────────────────────────────
const plans = [
  {
    tier: '免费版', currency: '¥', price: '0', period: '/ 永久', popular: false,
    desc: '个人产品经理快速上手，注册即用基础工作台。',
    cta: '免费注册',
    ctaHref: '/register',
    features: [
      { text: '1 个主账号', enabled: true },
      { text: '需求文档与需求池', enabled: true },
      { text: '原型预览台（不含 AI 助手）', enabled: true },
      { text: '知识库与竞品分析', enabled: true },
      { text: 'MCP 集成（Cursor）', enabled: true },
    ],
  },
  {
    tier: '升级版', currency: '', price: '申请开通', period: '', popular: true,
    desc: '免费版 + 预览台 AI 助手，工作台一键申请。',
    cta: '进入工作台申请',
    ctaHref: '/login?redirect=/upgrade',
    features: [
      { text: '免费版的全部功能', enabled: true },
      { text: '预览台「AI 助手」可用', enabled: true },
      { text: '原型阅读、PRD 提问、批注调整', enabled: true },
      { text: '工作台一键提交申请', enabled: true },
      { text: '运营审核后自动生效', enabled: true },
    ],
  },
  {
    tier: '专业版', currency: '', price: '联系开通', period: '', popular: false,
    desc: '1 主账号 + 最多 10 子账号，团队协作。',
    cta: '联系运营开通',
    ctaHref: 'mailto:support@pm-workbench.com',
    features: [
      { text: '升级版的全部功能', enabled: true },
      { text: '1 主账号 + 最多 10 子账号', enabled: true },
      { text: '子账号共享同一租户数据', enabled: true },
      { text: '主账号管理团队账号', enabled: true },
      { text: 'MCP Key 主账号统一配置', enabled: true },
    ],
  },
]

function onPricingCta(plan) {
  if (!plan?.ctaHref) return
  if (plan.ctaHref.startsWith('mailto:')) {
    window.location.href = plan.ctaHref
  } else {
    navigateTo(plan.ctaHref)
  }
}

// ── CTA Trust ─────────────────────────────────────────────────────────────────
const trustItems = [
  { icon: '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>', text: '数据加密存储' },
  { icon: '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>', text: '按用户数据隔离' },
  { icon: '<svg width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>', text: '人工开通即用' },
]

// ── Reveal animation ─────────────────────────────────────────────────────────
onMounted(() => {
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible')
        observer.unobserve(entry.target)
      }
    })
  }, { threshold: 0.1, rootMargin: '0px 0px -48px 0px' })
  document.querySelectorAll('.reveal').forEach(el => observer.observe(el))
})
</script>

<style scoped>
/* ── Hero ─────────────────────────────────────────────────────────────────── */
.hero {
  position: relative; overflow: hidden;
  padding: 140px 0 0;
  background: var(--gray-900);
  min-height: 100vh;
  display: flex; flex-direction: column;
}
.hero-bg {
  position: absolute; inset: 0; z-index: 0;
  background:
    radial-gradient(ellipse 80% 60% at 20% 30%,  rgba(37,99,235,.55) 0%, transparent 60%),
    radial-gradient(ellipse 60% 50% at 80% 20%,  rgba(14,165,233,.40) 0%, transparent 55%),
    radial-gradient(ellipse 50% 40% at 50% 100%, rgba(16,185,129,.20) 0%, transparent 60%),
    var(--gray-900);
}
.hero-grid {
  position: absolute; inset: 0; z-index: 1; opacity: .12;
  background-image: radial-gradient(circle, rgba(255,255,255,.8) 1px, transparent 1px);
  background-size: 40px 40px;
}
.hero-orb { position: absolute; border-radius: 50%; filter: blur(60px); z-index: 1; pointer-events: none; }
.hero-orb-1 { width: 500px; height: 500px; background: rgba(37,99,235,.25); top: -100px; left: -150px; }
.hero-orb-2 { width: 400px; height: 400px; background: rgba(14,165,233,.2); top: 50px; right: -100px; }
.hero-orb-3 { width: 300px; height: 300px; background: rgba(16,185,129,.15); bottom: 100px; left: 30%; }

.hero-inner {
  position: relative; z-index: 10;
  display: flex; flex-direction: column; align-items: center;
  text-align: center; padding: 0 32px;
}

.hero-announcement {
  display: inline-flex; align-items: center; gap: 10px;
  background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.15);
  border-radius: 99px; padding: 7px 18px 7px 8px;
  font-size: 13.5px; color: rgba(255,255,255,.85);
  backdrop-filter: blur(12px);
  margin-bottom: 32px; cursor: pointer;
  transition: background .2s, border-color .2s;
}
.hero-announcement:hover { background: rgba(255,255,255,.13); border-color: rgba(255,255,255,.25); }
.hero-announcement-badge {
  background: linear-gradient(90deg, var(--primary-500), var(--accent-500));
  color: #fff; font-size: 11px; font-weight: 700;
  padding: 3px 9px; border-radius: 99px;
}
.hero-announcement-arrow { color: rgba(255,255,255,.5); font-size: 16px; margin-left: 2px; }

.hero-headline {
  font-size: clamp(44px, 6vw, 72px);
  font-weight: 900; line-height: 1.06; letter-spacing: -.04em;
  color: #fff; max-width: 900px; margin-bottom: 24px;
}
.line-accent { display: block; }

.hero-sub {
  font-size: clamp(17px, 2vw, 20px); line-height: 1.7;
  color: rgba(255,255,255,.65); max-width: 620px; margin-bottom: 40px;
}
.hero-sub strong { color: rgba(255,255,255,.9); font-weight: 600; }

.hero-actions { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; margin-bottom: 24px; }
.hero-trust { font-size: 13.5px; color: rgba(255,255,255,.4); }
.hero-trust span { color: rgba(255,255,255,.6); }

.hero-stats {
  display: flex; gap: 40px; justify-content: center;
  margin-top: 56px; margin-bottom: 64px;
  border-top: 1px solid rgba(255,255,255,.1); padding-top: 40px;
}
.hero-stat { text-align: center; }
.hero-stat-border { border-left: 1px solid rgba(255,255,255,.08); border-right: 1px solid rgba(255,255,255,.08); padding: 0 40px; }
.hero-stat-border-right { border-right: 1px solid rgba(255,255,255,.08); padding-right: 40px; }
.hero-stat-num { font-size: 32px; font-weight: 800; color: #fff; letter-spacing: -.03em; line-height: 1; margin-bottom: 6px; }
.hero-stat-num span { background: linear-gradient(90deg, var(--accent-400), var(--primary-400)); -webkit-background-clip: text; -webkit-text-fill-color: transparent; background-clip: text; }
.hero-stat-label { font-size: 13.5px; color: rgba(255,255,255,.45); }

/* Mockup */
.hero-mockup-wrap {
  position: relative; z-index: 10; width: 100%; max-width: 1100px;
  margin: 0 auto; padding: 0 32px;
}
.hero-mockup {
  background: rgba(255,255,255,.06);
  border: 1px solid rgba(255,255,255,.12);
  border-radius: 20px 20px 0 0; padding: 3px;
  box-shadow: 0 -20px 80px rgba(37,99,235,.2), 0 0 0 1px rgba(255,255,255,.05);
  overflow: hidden;
}
.mockup-titlebar { background: #1a2235; padding: 12px 16px; display: flex; align-items: center; gap: 8px; border-radius: 16px 16px 0 0; }
.mockup-dots { display: flex; gap: 6px; }
.mockup-dot { width: 11px; height: 11px; border-radius: 50%; }
.mockup-url { flex: 1; background: rgba(255,255,255,.06); border-radius: 6px; padding: 5px 12px; font-size: 12px; color: rgba(255,255,255,.35); text-align: center; font-family: monospace; }
.mockup-body { background: #0f1724; display: grid; grid-template-columns: 220px 1fr; min-height: 400px; border-radius: 0 0 14px 14px; }
.mockup-sidebar { background: #111827; border-right: 1px solid rgba(255,255,255,.05); padding: 16px 12px; }
.mockup-logo { display: flex; align-items: center; gap: 8px; padding: 8px 10px 16px; border-bottom: 1px solid rgba(255,255,255,.06); margin-bottom: 12px; }
.mockup-logo-icon { width: 28px; height: 28px; background: var(--primary-600); border-radius: 7px; display: flex; align-items: center; justify-content: center; }
.mockup-logo-text { font-size: 14px; font-weight: 700; color: #fff; }
.mockup-nav-item { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 7px; font-size: 12.5px; color: rgba(255,255,255,.4); margin-bottom: 2px; }
.mockup-nav-item.active { background: rgba(37,99,235,.2); color: #60a5fa; }
.mockup-main { padding: 20px; overflow: hidden; }
.mockup-header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 18px; }
.mockup-title { font-size: 16px; font-weight: 700; color: #f1f5f9; }
.mockup-date { font-size: 11.5px; color: rgba(255,255,255,.3); }
.mockup-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 16px; }
.mockup-stat-card { background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.07); border-radius: 10px; padding: 12px; }
.mockup-stat-label { font-size: 10.5px; color: rgba(255,255,255,.35); margin-bottom: 4px; }
.mockup-stat-value { font-size: 20px; font-weight: 800; color: #f1f5f9; line-height: 1; margin-bottom: 4px; }
.mockup-stat-trend { font-size: 10.5px; }
.mockup-charts { display: grid; grid-template-columns: 1fr 300px; gap: 12px; }

/* 快速入口卡 */
.mockup-entry-list { display: flex; flex-direction: column; gap: 10px; }
.mockup-entry-card {
  display: flex; align-items: center; gap: 12px;
  background: rgba(255,255,255,.04);
  border: 1px solid rgba(255,255,255,.07);
  border-left: 3px solid rgba(255,255,255,.2);
  border-radius: 10px;
  padding: 12px 14px;
}
.mockup-entry-card--purple { border-left-color: #8b5cf6; }
.mockup-entry-card--cyan { border-left-color: #06b6d4; }
.mockup-entry-card--green { border-left-color: #10b981; }
.mockup-entry-card__icon {
  width: 28px; height: 28px; border-radius: 8px;
  display: flex; align-items: center; justify-content: center;
  flex-shrink: 0;
  background: rgba(255,255,255,.06);
  color: rgba(255,255,255,.85);
}
.mockup-entry-card--purple .mockup-entry-card__icon { background: rgba(139,92,246,.18); color: #c4b5fd; }
.mockup-entry-card--cyan .mockup-entry-card__icon { background: rgba(6,182,212,.18); color: #67e8f9; }
.mockup-entry-card--green .mockup-entry-card__icon { background: rgba(16,185,129,.18); color: #6ee7b7; }
.mockup-entry-card__body { flex: 1; min-width: 0; }
.mockup-entry-card__title { font-size: 12.5px; font-weight: 700; color: rgba(255,255,255,.92); margin-bottom: 2px; }
.mockup-entry-card__text { font-size: 11px; color: rgba(255,255,255,.45); line-height: 1.4; }
.mockup-entry-card__arrow { font-size: 14px; color: rgba(255,255,255,.3); flex-shrink: 0; }

/* 进行中的迭代面板 */
.mockup-iter-panel {
  background: rgba(255,255,255,.04);
  border: 1px solid rgba(255,255,255,.07);
  border-radius: 10px;
  padding: 12px 14px;
  display: flex; flex-direction: column; gap: 10px;
}
.mockup-iter-panel__head { display: flex; justify-content: space-between; align-items: center; }
.mockup-iter-panel__title { font-size: 11px; color: rgba(255,255,255,.7); font-weight: 700; text-transform: uppercase; letter-spacing: .06em; }
.mockup-iter-panel__hint { font-size: 10px; color: rgba(255,255,255,.35); }
.mockup-iter-list { display: flex; flex-direction: column; gap: 8px; }
.mockup-iter-col {
  border-radius: 8px;
  background: rgba(255,255,255,.03);
  border-left: 3px solid rgba(255,255,255,.2);
  padding: 8px 10px;
  display: flex; flex-direction: column; gap: 6px;
}
.mockup-iter-col--developing { border-left-color: #f59e0b; }
.mockup-iter-col--designing { border-left-color: #8b5cf6; }
.mockup-iter-col--scheduling { border-left-color: #0ea5e9; }
.mockup-iter-col--testing { border-left-color: #14b8a6; }
.mockup-iter-col__head { display: flex; justify-content: space-between; align-items: center; }
.mockup-iter-col__name { font-size: 11.5px; font-weight: 700; color: rgba(255,255,255,.88); }
.mockup-iter-col__tag {
  font-size: 9.5px; font-weight: 600;
  padding: 1px 7px; border-radius: 999px;
  background: rgba(255,255,255,.08);
  color: rgba(255,255,255,.6);
}
.mockup-iter-col--developing .mockup-iter-col__tag { background: rgba(245,158,11,.18); color: #fcd34d; }
.mockup-iter-col--designing .mockup-iter-col__tag { background: rgba(139,92,246,.18); color: #c4b5fd; }
.mockup-iter-col--scheduling .mockup-iter-col__tag { background: rgba(14,165,233,.18); color: #7dd3fc; }
.mockup-iter-col--testing .mockup-iter-col__tag { background: rgba(20,184,166,.18); color: #5eead4; }
.mockup-iter-doc {
  background: rgba(255,255,255,.03);
  border: 1px solid rgba(255,255,255,.05);
  border-radius: 6px;
  padding: 6px 8px;
  display: flex; flex-direction: column; gap: 3px;
}
.mockup-iter-doc__title { font-size: 11px; color: rgba(255,255,255,.85); font-weight: 600; }
.mockup-iter-doc__meta { display: flex; justify-content: space-between; align-items: center; font-size: 9.5px; color: rgba(255,255,255,.4); }
.mockup-iter-doc__status {
  padding: 0 5px;
  border-radius: 3px;
  font-weight: 600;
  background: rgba(255,255,255,.06);
  color: rgba(255,255,255,.55);
}
.mockup-iter-doc__status--progress { background: rgba(245,158,11,.18); color: #fcd34d; }
.mockup-iter-doc__status--review { background: rgba(6,182,212,.18); color: #67e8f9; }
.mockup-iter-doc__status--draft { background: rgba(148,163,184,.18); color: #cbd5e1; }

/* Logos ticker */
.logos-section { background: var(--gray-50); border-top: 1px solid var(--gray-100); border-bottom: 1px solid var(--gray-100); padding: 48px 0; overflow: hidden; }
.logos-label { text-align: center; font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .1em; color: var(--gray-400); margin-bottom: 28px; }
.logos-ticker-wrap { overflow: hidden; position: relative; }
.logos-ticker-wrap::before,
.logos-ticker-wrap::after { content: ''; position: absolute; top: 0; bottom: 0; z-index: 2; width: 80px; }
.logos-ticker-wrap::before { left: 0; background: linear-gradient(to right, var(--gray-50), transparent); }
.logos-ticker-wrap::after  { right: 0; background: linear-gradient(to left,  var(--gray-50), transparent); }
.logos-ticker { display: flex; align-items: center; animation: ticker 28s linear infinite; width: max-content; }
.logos-ticker:hover { animation-play-state: paused; }
.logo-item { padding: 0 40px; font-size: 20px; font-weight: 900; color: var(--gray-400); letter-spacing: -.02em; transition: color .2s; }
.logo-item:hover { color: var(--primary-600); }

/* Features */
.features-section { padding: 120px 0; }
.features-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; }
.feature-card {
  background: #fff; border: 1px solid var(--gray-200);
  border-radius: var(--radius-2xl); padding: 32px;
  transition: transform .22s ease, box-shadow .22s ease, border-color .22s ease;
  position: relative; overflow: hidden;
}
.feature-card::before {
  content: ''; position: absolute; top: 0; left: 0; right: 0; height: 3px;
  background: linear-gradient(90deg, var(--primary-500), var(--accent-500));
  transform: scaleX(0); transform-origin: left; transition: transform .3s ease;
}
.feature-card:hover { transform: translateY(-6px); box-shadow: var(--shadow-xl); border-color: transparent; }
.feature-card:hover::before { transform: scaleX(1); }
.feature-icon { width: 52px; height: 52px; border-radius: var(--radius-lg); display: flex; align-items: center; justify-content: center; margin-bottom: 22px; }
.feature-title { font-size: 18px; font-weight: 700; color: var(--gray-900); margin-bottom: 10px; }
.feature-desc { font-size: 14.5px; line-height: 1.68; color: var(--gray-500); margin-bottom: 20px; }
.feature-list { list-style: none; display: flex; flex-direction: column; gap: 8px; }
.feature-list li { display: flex; align-items: center; gap: 8px; font-size: 13.5px; color: var(--gray-600); }
.feature-check { width: 18px; height: 18px; border-radius: 50%; background: var(--accent-50); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }

.feature-highlight {
  margin-top: 80px; display: grid; grid-template-columns: 1fr 1fr; gap: 48px;
  align-items: center; padding: 56px; background: var(--gray-50);
  border: 1px solid var(--gray-100); border-radius: 28px;
}
.feature-highlight-visual { background: var(--gray-900); border-radius: 20px; overflow: hidden; box-shadow: var(--shadow-xl); }
.feature-highlight-inner { padding: 40px 32px; }
.feature-highlight-inner .overline { margin-bottom: 14px; }
.feature-tag-group { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 28px; }
.feature-tag { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 500; color: var(--gray-700); background: #fff; border: 1px solid var(--gray-200); border-radius: 8px; padding: 6px 12px; }
.feature-tag-dot { width: 8px; height: 8px; border-radius: 50%; }

/* Status Flow */
.status-flow-section { padding: 100px 0; background: linear-gradient(180deg, #fafbff 0%, #f4f6fb 100%); position: relative; }

.flow-board {
  margin-top: 56px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}
.flow-lane {
  background: #fff;
  border: 1px solid var(--gray-100);
  border-left: 4px solid var(--primary-500);
  border-radius: 18px;
  padding: 22px 26px;
  box-shadow: 0 4px 14px rgba(15,23,42,.04);
}
.flow-lane--req  { border-left-color: #8b5cf6; }
.flow-lane--doc  { border-left-color: #6366f1; }
.flow-lane--iter { border-left-color: #10b981; }
.flow-lane__head {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 16px;
  flex-wrap: wrap;
}
.flow-lane__badge {
  display: inline-flex;
  align-items: center;
  font-size: 13px;
  font-weight: 800;
  color: #fff;
  padding: 6px 14px;
  border-radius: 999px;
  background: linear-gradient(135deg, var(--primary-600), var(--primary-500));
  letter-spacing: .04em;
}
.flow-lane--req  .flow-lane__badge { background: linear-gradient(135deg,#7c3aed,#a855f7); }
.flow-lane--doc  .flow-lane__badge { background: linear-gradient(135deg,#4f46e5,#6366f1); }
.flow-lane--iter .flow-lane__badge { background: linear-gradient(135deg,#059669,#10b981); }
.flow-lane__hint {
  font-size: 13px;
  color: var(--gray-500);
}
.flow-pills {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 8px;
}
.flow-pills--side {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px dashed var(--gray-200);
}
.flow-pills__label {
  font-size: 12px;
  color: var(--gray-400);
  font-weight: 600;
  margin-right: 6px;
}
.flow-pill {
  display: inline-flex;
  align-items: center;
  font-size: 13.5px;
  font-weight: 600;
  padding: 7px 14px;
  border-radius: 10px;
  background: var(--gray-100);
  color: var(--gray-700);
  border: 1px solid transparent;
  white-space: nowrap;
}
.flow-pill--sm { font-size: 12px; padding: 4px 10px; }
.flow-pill[data-tone="gray"]    { background: #f1f5f9; color: #475569; }
.flow-pill[data-tone="indigo"]  { background: #eef2ff; color: #4338ca; border-color: #c7d2fe; }
.flow-pill[data-tone="purple"]  { background: #f5f3ff; color: #6d28d9; border-color: #ddd6fe; }
.flow-pill[data-tone="orange"]  { background: #fff7ed; color: #c2410c; border-color: #fed7aa; }
.flow-pill[data-tone="green"]   { background: #ecfdf5; color: #047857; border-color: #a7f3d0; }
.flow-pill[data-tone="amber"]   { background: #fffbeb; color: #b45309; border-color: #fde68a; }
.flow-pill[data-tone="slate"]   { background: #f8fafc; color: #475569; border-color: #e2e8f0; }
.flow-pill[data-tone="red"]     { background: #fef2f2; color: #b91c1c; border-color: #fecaca; }
.flow-arrow {
  font-size: 16px;
  font-weight: 700;
  color: var(--gray-400);
  margin: 0 2px;
}
.flow-arrow--cascade {
  color: #10b981;
  font-size: 18px;
}

.flow-rules {
  margin-top: 36px;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 14px;
}
.flow-rule {
  background: #fff;
  border: 1px solid var(--gray-100);
  border-radius: 16px;
  padding: 18px 22px;
  display: flex;
  gap: 16px;
  box-shadow: 0 2px 8px rgba(15,23,42,.03);
  transition: transform .15s, box-shadow .15s;
}
.flow-rule:hover { transform: translateY(-2px); box-shadow: 0 8px 22px rgba(15,23,42,.07); }
.flow-rule__num {
  flex-shrink: 0;
  width: 34px;
  height: 34px;
  border-radius: 10px;
  display: flex;
  align-items: center;
  justify-content: center;
  color: #fff;
  font-weight: 800;
  font-size: 16px;
  background: linear-gradient(135deg,#6366f1,#8b5cf6);
}
.flow-rule__body { flex: 1; min-width: 0; }
.flow-rule__trigger {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin-bottom: 10px;
}
.flow-rule__label {
  font-size: 11px;
  font-weight: 700;
  color: var(--gray-400);
  text-transform: uppercase;
  letter-spacing: .08em;
}
.flow-rule__title {
  font-size: 15px;
  font-weight: 700;
  color: var(--gray-900);
}
.flow-rule__detail {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 8px;
  align-items: center;
}
.flow-chip {
  display: inline-flex;
  align-items: center;
  font-size: 12.5px;
  font-weight: 600;
  padding: 4px 10px;
  border-radius: 8px;
  background: #f1f5f9;
  color: #475569;
}
.flow-chip[data-tone="indigo"] { background: #eef2ff; color: #4338ca; }
.flow-chip[data-tone="purple"] { background: #f5f3ff; color: #6d28d9; }
.flow-chip[data-tone="orange"] { background: #fff7ed; color: #c2410c; }
.flow-chip[data-tone="green"]  { background: #ecfdf5; color: #047857; }
.flow-rule__arrow {
  font-size: 13px;
  color: var(--gray-400);
  font-weight: 700;
}

.flow-footnote {
  margin-top: 24px;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 20px;
  background: rgba(99,102,241,.06);
  border: 1px solid rgba(99,102,241,.18);
  border-radius: 12px;
  font-size: 13.5px;
  color: var(--gray-600);
  b { color: var(--gray-900); }
}
.flow-footnote__icon {
  color: var(--primary-600);
  display: inline-flex;
  align-items: center;
}

/* Integrations */
.integrations-section { padding: 100px 0; background: var(--gray-900); overflow: hidden; position: relative; }
.integrations-bg { position: absolute; inset: 0; background: radial-gradient(ellipse 60% 80% at 50% 50%, rgba(37,99,235,.15) 0%, transparent 70%); }
.integrations-inner { position: relative; z-index: 2; }
.integrations-grid { display: grid; grid-template-columns: repeat(6, 1fr); gap: 12px; margin-top: 56px; }
.integration-card { background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.08); border-radius: var(--radius-xl); padding: 20px 12px; text-align: center; transition: background .2s, border-color .2s, transform .2s; }
.integration-card:hover { background: rgba(255,255,255,.11); border-color: rgba(255,255,255,.18); transform: translateY(-3px); }
.integration-card.dashed { background: rgba(255,255,255,.03); border-style: dashed; }
.integration-icon { width: 44px; height: 44px; border-radius: 12px; display: flex; align-items: center; justify-content: center; margin: 0 auto 10px; font-size: 22px; }
.integration-name { font-size: 12px; font-weight: 600; color: rgba(255,255,255,.5); }

/* Testimonials */
.testimonials-section { padding: 120px 0; background: var(--gray-50); }
.testimonials-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
.testimonial-card {
  background: #fff; border: 1px solid var(--gray-200);
  border-radius: var(--radius-2xl); padding: 28px;
  display: flex; flex-direction: column;
  transition: transform .22s ease, box-shadow .22s ease;
}
.testimonial-card:hover { transform: translateY(-4px); box-shadow: var(--shadow-lg); }
.testimonial-card:nth-child(3) { margin-top: -20px; }
.stars { display: flex; gap: 3px; margin-bottom: 16px; }
.star { color: #fbbf24; font-size: 17px; }
.testimonial-quote { font-size: 15px; line-height: 1.7; color: var(--gray-700); margin-bottom: 20px; flex: 1; font-style: italic; }
.testimonial-quote::before { content: '"'; }
.testimonial-quote::after  { content: '"'; }
.testimonial-author { display: flex; align-items: center; gap: 12px; padding-top: 16px; border-top: 1px solid var(--gray-100); }
.testimonial-avatar { width: 42px; height: 42px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 16px; font-weight: 800; color: #fff; flex-shrink: 0; }
.testimonial-name { font-size: 14px; font-weight: 700; color: var(--gray-900); }
.testimonial-role { font-size: 12.5px; color: var(--gray-400); }

.testimonial-featured {
  grid-column: span 3;
  background: linear-gradient(135deg, var(--primary-900), var(--primary-700));
  border: none; color: #fff; padding: 48px 56px; border-radius: 24px;
  display: grid; grid-template-columns: 1fr 1fr; gap: 48px; align-items: center;
  margin-bottom: 20px;
}
.testimonial-featured-quote { font-size: clamp(20px, 2.5vw, 26px); font-weight: 700; line-height: 1.45; color: rgba(255,255,255,.95); font-style: italic; }
.testimonial-featured-quote::before { content: '"'; color: var(--accent-400); font-size: 60px; line-height: .5; vertical-align: -.25em; margin-right: 4px; font-style: normal; }
.testimonial-featured-meta { display: flex; flex-direction: column; gap: 6px; margin-top: 24px; }
.testimonial-featured-name { font-size: 16px; font-weight: 700; color: #fff; }
.testimonial-featured-role { font-size: 13.5px; color: rgba(255,255,255,.55); }
.testimonial-featured-stats { display: flex; gap: 32px; }
.testimonial-featured-stat-num { font-size: 36px; font-weight: 900; color: var(--accent-400); letter-spacing: -.03em; line-height: 1; }
.testimonial-featured-stat-label { font-size: 13px; color: rgba(255,255,255,.5); margin-top: 4px; }

/* Pricing */
.pricing-section { padding: 120px 0; }
.pricing-cards { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; margin-top: 64px; }
.pricing-card { background: #fff; border: 1px solid var(--gray-200); border-radius: 24px; padding: 36px; position: relative; transition: transform .22s, box-shadow .22s; }
.pricing-card:hover { transform: translateY(-4px); box-shadow: var(--shadow-lg); }
.pricing-card.popular { border-color: var(--primary-200); border-width: 2px; background: linear-gradient(180deg, var(--primary-50) 0%, #fff 100%); }
.pricing-popular-badge { position: absolute; top: -13px; left: 50%; transform: translateX(-50%); background: linear-gradient(90deg, var(--primary-600), #0ea5e9); color: #fff; font-size: 12px; font-weight: 700; padding: 4px 16px; border-radius: 99px; box-shadow: 0 2px 8px rgba(37,99,235,.35); white-space: nowrap; }
.pricing-plan { font-size: 13px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: var(--gray-400); margin-bottom: 10px; }
.pricing-card.popular .pricing-plan { color: var(--primary-600); }
.pricing-price-wrap { display: flex; align-items: flex-end; gap: 6px; margin-bottom: 6px; }
.pricing-currency { font-size: 22px; font-weight: 700; color: var(--gray-700); line-height: 1.6; }
.pricing-price { font-size: 52px; font-weight: 900; color: var(--gray-900); line-height: 1; letter-spacing: -.04em; }
.pricing-period { font-size: 14px; color: var(--gray-400); padding-bottom: 2px; }
.pricing-desc { font-size: 14px; color: var(--gray-500); margin-bottom: 24px; line-height: 1.6; }
.pricing-divider { height: 1px; background: var(--gray-100); margin-bottom: 24px; }
.pricing-features { list-style: none; display: flex; flex-direction: column; gap: 10px; margin-bottom: 32px; }
.pricing-feature { display: flex; align-items: center; gap: 10px; font-size: 14px; color: var(--gray-600); }
.pricing-feature.disabled { color: var(--gray-300); }
.pricing-feature-check { width: 18px; height: 18px; border-radius: 50%; background: var(--accent-50); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.pricing-feature.disabled .pricing-feature-check { background: var(--gray-100); }
.pricing-btn { width: 100%; padding: 13px; font-size: 15px; font-weight: 600; border-radius: var(--radius-lg); border: none; cursor: pointer; transition: all .18s; }
.pricing-btn-primary { background: var(--primary-600); color: #fff; box-shadow: var(--shadow-blue); }
.pricing-btn-primary:hover { background: var(--primary-700); transform: translateY(-1px); }
.pricing-btn-outline { background: transparent; color: var(--gray-700); border: 1.5px solid var(--gray-200); }
.pricing-btn-outline:hover { border-color: var(--primary-300); color: var(--primary-600); background: var(--primary-50); }

/* CTA */
.cta-section { padding: 120px 0; }
.cta-inner { position: relative; overflow: hidden; background: var(--gray-900); border-radius: 32px; padding: 80px 64px; text-align: center; }
.cta-bg { position: absolute; inset: 0; background: radial-gradient(ellipse 70% 80% at 50% 120%, rgba(37,99,235,.5) 0%, transparent 60%), radial-gradient(ellipse 40% 40% at 80% 10%, rgba(14,165,233,.3) 0%, transparent 50%); }
.cta-grid-overlay { position: absolute; inset: 0; opacity: .06; background-image: radial-gradient(circle, rgba(255,255,255,.9) 1px, transparent 1px); background-size: 36px 36px; }
.cta-content { position: relative; z-index: 2; }
.cta-badge { display: inline-flex; align-items: center; gap: 7px; background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.15); color: rgba(255,255,255,.8); font-size: 13px; font-weight: 600; padding: 6px 16px; border-radius: 99px; margin-bottom: 28px; }
.cta-title { font-size: clamp(32px, 4vw, 48px); font-weight: 900; line-height: 1.1; letter-spacing: -.03em; color: #fff; margin-bottom: 16px; }
.cta-sub { font-size: 18px; color: rgba(255,255,255,.6); margin-bottom: 40px; max-width: 520px; margin-left: auto; margin-right: auto; }
.cta-actions { display: flex; flex-wrap: wrap; gap: 12px; justify-content: center; margin-bottom: 32px; }
.cta-trust-row { display: flex; align-items: center; justify-content: center; gap: 28px; }
.cta-trust-item { display: flex; align-items: center; gap: 7px; font-size: 13.5px; color: rgba(255,255,255,.45); }
.cta-trust-icon { color: rgba(255,255,255,.3); }

/* Responsive */
@media (max-width: 1024px) {
  .features-grid { grid-template-columns: repeat(2, 1fr); }
  .feature-highlight { grid-template-columns: 1fr; }
  .mockup-body { grid-template-columns: 1fr; }
  .mockup-sidebar { display: none; }
  .pricing-cards { grid-template-columns: 1fr; max-width: 420px; margin-left: auto; margin-right: auto; }
  .integrations-grid { grid-template-columns: repeat(3, 1fr); }
  .testimonial-featured { grid-template-columns: 1fr; }
  .flow-rules { grid-template-columns: 1fr; }
}
@media (max-width: 768px) {
  .hero-inner { padding: 0 20px; }
  .hero-stats { flex-wrap: wrap; gap: 24px; }
  .hero-mockup-wrap { padding: 0 20px; }
  .features-grid { grid-template-columns: 1fr; }
  .testimonials-grid { grid-template-columns: 1fr; }
  .testimonial-card:nth-child(3) { margin-top: 0; }
  .integrations-grid { grid-template-columns: repeat(2, 1fr); }
  .cta-inner { padding: 48px 24px; }
  .flow-lane { padding: 18px 16px; }
  .flow-pill { font-size: 12.5px; padding: 6px 10px; }
  .flow-arrow { font-size: 14px; }
}
</style>
