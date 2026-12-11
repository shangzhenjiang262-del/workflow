<template>
  <div class="pp-page">
    <!-- ====== HERO ====== -->
    <section class="pp-hero">
      <div class="pp-hero-bg"></div>
      <div class="pp-hero-grid"></div>
      <div class="pp-hero-orb pp-hero-orb-1"></div>
      <div class="pp-hero-orb pp-hero-orb-2 float"></div>

      <div class="container pp-hero-inner">
        <div class="pp-hero-copy">
          <div class="pp-hero-badge anim-fade-in">
            <span class="pp-hero-badge-dot pulse"></span>
            核心功能 · 原型预览台
          </div>
          <h1 class="pp-hero-title anim-fade-up delay-1">
            把原型、批注、评审与 AI
            <span class="grad-text">收进同一块画布</span>
          </h1>
          <p class="pp-hero-sub anim-fade-up delay-2">
            上传 HTML 原型或粘贴 Axure 云端链接，预览台自动注入
            <strong>数字气泡批注</strong>，挂上 <strong>PRD 上下文</strong>，再叫上
            <strong>AI 助手</strong> 一起读图、提问、改稿 —— 评审不再靠截图和会议来回拉扯。
          </p>
          <div class="pp-hero-actions anim-fade-up delay-3">
            <NuxtLink to="/register" class="btn btn-white">
              <svg width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><polyline points="13 17 18 12 13 7"/><polyline points="6 17 11 12 6 7"/></svg>
              免费体验预览台
            </NuxtLink>
            <a href="#anatomy" class="btn btn-ghost-white">看看它长什么样</a>
          </div>
          <div class="pp-hero-tags anim-fade-up delay-4">
            <span>HTML / Axure 双通道</span><i></i>
            <span>YAML 数字气泡批注</span><i></i>
            <span>AI 助手读图改稿</span><i></i>
            <span>公网只读分享</span>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== 解剖：4 区布局 ====== -->
    <section id="anatomy" class="pp-section">
      <div class="container">
        <div class="section-header reveal">
          <div class="overline">界面解剖</div>
          <h2 class="h2" style="color:var(--gray-900)">一屏之内，四个协作区各司其职</h2>
          <p class="lead" style="margin-top:14px;">
            左侧管原型、中间看画布、右侧问 AI、底部切状态 —— 一次评审需要的一切，都在这一屏里。
          </p>
        </div>

        <div class="pp-anatomy reveal">
          <div class="pp-app">
            <!-- 顶栏 -->
            <div class="pp-app__top">
              <span class="pp-app__title">动态不限量优化 · 原型预览台</span>
              <span class="pp-app__sub">原型页面：GloryCloud-动态不限量</span>
              <span class="pp-app__ai-pill"><i class="pulse"></i>AI 助手 · 就绪</span>
            </div>

            <div class="pp-app__body">
              <!-- ① 列表 -->
              <div class="pp-zone pp-list" data-z="1">
                <div class="pp-list__tabs">
                  <span class="is-on">列表</span><span>PRD</span><span>批注</span><span>评论</span><span>画板</span>
                </div>
                <div class="pp-list__item" v-for="(p, i) in protoList" :key="p.name" :class="{ 'is-on': i === 2 }">
                  <div class="pp-list__name">{{ p.name }}</div>
                  <div class="pp-list__file">{{ p.file }}</div>
                </div>
                <div class="pp-list__add">+ 添加原型</div>
              </div>

              <!-- ② 预览画布 -->
              <div class="pp-zone pp-canvas" data-z="2">
                <div class="pp-card">
                  <div class="pp-card__check">✓</div>
                  <div class="pp-card__h">Payment Result <span class="pp-req">REQ-2</span></div>
                  <div class="pp-card__sub">Your Dynamic Unlimited plan is now active.</div>
                  <div class="pp-card__divider">Order Details</div>
                  <div class="pp-card__row"><span>Order ID</span><b>GC-20260520-X9Y8</b><span class="pp-bub">7</span></div>
                  <div class="pp-card__row"><span>Plan</span><b>Dynamic Unlimited</b></div>
                  <div class="pp-card__row pp-card__row--hl">
                    <span class="pp-new">NEW</span><span>Server Location</span><b class="pp-rand">Random</b><span class="pp-bub">8</span>
                  </div>
                  <div class="pp-card__row"><span>Amount</span><b>$199.00</b></div>
                  <div class="pp-card__btns"><span class="pp-card__btn">Continue Shopping</span><span class="pp-card__btn pp-card__btn--p">Go to Dashboard</span></div>
                </div>
              </div>

              <!-- ③ AI 助手 -->
              <div class="pp-zone pp-ai" data-z="3">
                <div class="pp-ai__head"><i class="pulse"></i>AI 助手</div>
                <div class="pp-ai__ctx">
                  <span class="is-on">✓ 带 PRD</span>
                  <span class="is-on">✓ 带当前页 HTML</span>
                </div>
                <div class="pp-ai__msg pp-ai__msg--me">把「账户状态」的启用改成红色</div>
                <div class="pp-ai__msg pp-ai__msg--ai">
                  已将启用颜色从绿色改为红色（<code>var(--green)</code> → <code>var(--red)</code>），并同步更新批注 #2 的规则说明。
                </div>
                <div class="pp-ai__bar"><span>问点什么，或让 AI 改原型 / PRD / 批注…</span><b>发送</b></div>
              </div>
            </div>

            <!-- ④ 底部状态图例 -->
            <div class="pp-app__legend">
              <span class="pp-leg__group">SCREEN <i>buy</i><i>pay</i><i class="is-on">result</i></span>
              <span class="pp-leg__group">RESULT STATE <i class="is-on">成功</i><i>分配中</i><i>失败</i></span>
              <span class="pp-leg__right">Legend：<em class="pp-req">REQ-2</em> <em class="pp-chg">data-change=new</em></span>
            </div>
          </div>

          <!-- 角标说明 -->
          <div class="pp-anatomy__notes">
            <div class="pp-note" v-for="z in zoneNotes" :key="z.n">
              <span class="pp-note__n">{{ z.n }}</span>
              <div>
                <div class="pp-note__t">{{ z.t }}</div>
                <div class="pp-note__d">{{ z.d }}</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== 能力深挖 ====== -->
    <section class="pp-section pp-section--alt">
      <div class="container">
        <div class="section-header reveal">
          <div class="overline">核心能力</div>
          <h2 class="h2" style="color:var(--gray-900)">从一份原型，到一场高效评审</h2>
        </div>

        <div class="pp-feat">
          <!-- 1 多原型 -->
          <div class="pp-feat-row reveal">
            <div class="pp-feat-copy">
              <div class="pp-feat-kicker">能力 01 · 原型来源</div>
              <h3 class="pp-feat-h">HTML 上传与 Axure 云端，统一一个入口</h3>
              <p class="pp-feat-p">
                本地 HTML 直接拖进来，Axure / 蓝湖等云端链接粘进来即可，全部从
                <code>/prototype-preview.html?documentId=…</code> 统一进入。
                同一需求下多份原型并列成列表，按页面切换不丢上下文。
              </p>
              <ul class="pp-feat-list">
                <li v-for="t in src" :key="t"><span class="pp-dot"></span>{{ t }}</li>
              </ul>
            </div>
            <div class="pp-feat-art">
              <div class="pp-mini-list">
                <div class="pp-mini-row" v-for="(p, i) in protoList" :key="p.name" :class="{ 'is-on': i === 2 }">
                  <span class="pp-mini-ico" :class="p.cloud ? 'is-cloud' : ''">{{ p.cloud ? '🔗' : '📄' }}</span>
                  <span class="pp-mini-name">{{ p.name }}</span>
                </div>
                <div class="pp-mini-add">+ 添加原型（HTML / 云端链接）</div>
              </div>
            </div>
          </div>

          <!-- 2 批注 -->
          <div class="pp-feat-row pp-feat-row--rev reveal">
            <div class="pp-feat-copy">
              <div class="pp-feat-kicker">能力 02 · 数字气泡批注</div>
              <h3 class="pp-feat-h">在原型上"贴标签"，规则写进 YAML</h3>
              <p class="pp-feat-p">
                每条批注是结构化 YAML，含
                <code>id / selector / label / entry / precondition / rules</code>；
                预览台据此在 iframe 里注入可点击的数字气泡，点开就是这条交互的前置条件与规则。
              </p>
              <div class="pp-tags">
                <span class="pp-tag">selector 精准定位</span>
                <span class="pp-tag">precondition 前置条件</span>
                <span class="pp-tag">rules 交互规则</span>
              </div>
            </div>
            <div class="pp-feat-art">
              <pre class="pp-yaml"><span class="l"><span class="k">- id</span>: bub-8</span>
<span class="l">  <span class="k">selector</span>: <span class="s">"#server-location .value"</span></span>
<span class="l">  <span class="k">label</span>: <span class="s">"8"</span></span>
<span class="l">  <span class="k">entry</span>: result</span>
<span class="l">  <span class="k">precondition</span>: <span class="s">"套餐=动态不限量"</span></span>
<span class="l">  <span class="k">rules</span>:</span>
<span class="l">    - 默认展示 <span class="s">Random</span>，带 <span class="c">data-change=new</span> 高亮</span>
<span class="l">    - 升级版可手选节点，余额不足跳充值</span></pre>
            </div>
          </div>

          <!-- 3 AI -->
          <div class="pp-feat-row reveal">
            <div class="pp-feat-copy">
              <div class="pp-feat-kicker">能力 03 · AI 助手</div>
              <h3 class="pp-feat-h">带着 PRD 和当前页 HTML 一起跟 AI 对话</h3>
              <p class="pp-feat-p">
                勾上「带 PRD」「带当前页 HTML」，AI 就拿到了完整上下文：可以读图找漏洞、回答 PRD 问题，
                也能直接改原型样式、改 PRD 正文、调整批注 —— 升级版用户专享。
              </p>
              <ul class="pp-feat-list">
                <li v-for="t in ai" :key="t"><span class="pp-dot"></span>{{ t }}</li>
              </ul>
            </div>
            <div class="pp-feat-art">
              <div class="pp-chat">
                <div class="pp-chat__ctx"><span>✓ 带 PRD</span><span>✓ 带当前页 HTML</span></div>
                <div class="pp-chat__me">这个启用状态改成红色</div>
                <div class="pp-chat__ai">
                  <i class="pulse"></i>
                  <div>已将「账户状态」中的启用颜色从绿色改为红色（<code>var(--green)</code> → <code>var(--red)</code>）。</div>
                </div>
                <div class="pp-chat__ops"><span class="is-p">应用到原型</span><span>继续追问</span></div>
              </div>
            </div>
          </div>

          <!-- 4 状态切换 -->
          <div class="pp-feat-row pp-feat-row--rev reveal">
            <div class="pp-feat-copy">
              <div class="pp-feat-kicker">能力 04 · 屏幕与状态切换</div>
              <h3 class="pp-feat-h">一份原型，覆盖成功 / 分配中 / 失败多态</h3>
              <p class="pp-feat-p">
                底部图例可在 <code>SCREEN</code>（buy / pay / result）和 <code>RESULT STATE</code>（成功 / 分配中 / 失败）之间切换，
                同一页面的多种状态不必拆成多份原型；<code>data-change=new</code> 自动高亮本次迭代新增的字段。
              </p>
              <div class="pp-tags">
                <span class="pp-tag">多屏切换</span>
                <span class="pp-tag">多状态预览</span>
                <span class="pp-tag pp-tag--chg">data-change 变更高亮</span>
              </div>
            </div>
            <div class="pp-feat-art">
              <div class="pp-legend-demo">
                <div class="pp-leg-line"><span class="pp-leg-k">SCREEN</span><i>buy</i><i>pay</i><i class="is-on">result</i></div>
                <div class="pp-leg-line"><span class="pp-leg-k">STATE</span><i class="is-on">成功</i><i>分配中</i><i>失败</i></div>
                <div class="pp-leg-foot"><em class="pp-req">REQ-2</em><em class="pp-chg">data-change=new</em></div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== 协作 & 分享 ====== -->
    <section class="pp-section">
      <div class="container">
        <div class="section-header reveal">
          <div class="overline">协作与分享</div>
          <h2 class="h2" style="color:var(--gray-900)">评审在台上完成，结论沉淀在文档里</h2>
        </div>
        <div class="pp-grid3">
          <div class="pp-card3 reveal" v-for="(c, i) in collab" :key="c.title" :class="`delay-${(i % 3) + 1}`">
            <div class="pp-card3__ico" :style="{ background: c.bg, color: c.color }" v-html="c.icon"></div>
            <div class="pp-card3__t">{{ c.title }}</div>
            <div class="pp-card3__d">{{ c.desc }}</div>
            <code v-if="c.code" class="pp-card3__code">{{ c.code }}</code>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== 工作流 ====== -->
    <section class="pp-section pp-section--alt">
      <div class="container">
        <div class="section-header reveal">
          <div class="overline">怎么用</div>
          <h2 class="h2" style="color:var(--gray-900)">四步，从原型到评审定稿</h2>
        </div>
        <div class="pp-steps">
          <div class="pp-step reveal" v-for="(s, i) in steps" :key="s.t" :class="`delay-${(i % 4) + 1}`">
            <div class="pp-step__n">{{ i + 1 }}</div>
            <div class="pp-step__t">{{ s.t }}</div>
            <div class="pp-step__d">{{ s.d }}</div>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== CTA ====== -->
    <section class="pp-cta-section">
      <div class="container">
        <div class="pp-cta reveal">
          <div class="pp-cta__bg"></div>
          <div class="pp-cta__content">
            <h2 class="pp-cta__title">把下一次原型评审，搬到预览台上</h2>
            <p class="pp-cta__sub">免费注册即可上传原型、添加批注；AI 助手随升级版开通。</p>
            <div class="pp-cta__actions">
              <NuxtLink to="/register" class="btn btn-white">免费注册</NuxtLink>
              <NuxtLink to="/features" class="btn btn-ghost-white">查看全部功能</NuxtLink>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
useHead({
  title: '原型预览台 — 产品经理 AI 工作台',
  meta: [{ name: 'description', content: '上传 HTML 或 Axure 原型，自动注入数字气泡批注，挂载 PRD 上下文，AI 助手读图改稿，公网只读分享 —— 产品经理 AI 工作台的核心原型评审能力。' }],
})

const protoList = [
  { name: '管理后台-动态不限量维护页', file: '管理后台-动态不限量维护页.html', cloud: false },
  { name: '海外资源管理后台-不限量主机', file: '海外资源管理后台-不限量主机.html', cloud: false },
  { name: 'GloryCloud-动态不限量', file: 'GloryCloud-动态不限量.html', cloud: false },
  { name: 'GloryCloud-套餐与订单列表', file: 'GloryCloud-套餐与订单列表.html', cloud: false },
  { name: 'OkeyProxy-动态不限量', file: 'OkeyProxy-动态不限量.html', cloud: true },
]

const zoneNotes = [
  { n: '1', t: '原型列表', d: '列表 / PRD / 批注 / 评论 / 画板五个页签，多份原型一键切换。' },
  { n: '2', t: '预览画布', d: 'iframe 内渲染真实原型，数字气泡叠加在元素上，点开看规则。' },
  { n: '3', t: 'AI 助手', d: '带 PRD、带当前页 HTML 上下文，读图、答疑、直接改稿。' },
  { n: '4', t: '状态图例', d: 'SCREEN 与 RESULT STATE 切换，data-change 高亮本次变更。' },
]

const src = [
  '本地 HTML 拖拽上传，单独 HTML 也能双击预览 UI',
  'Axure / 蓝湖等云端链接粘贴即用，须以 http:// 或 https:// 开头',
  '同一需求下多份原型并列，切换页面不丢评审上下文',
  '统一从 /prototype-preview.html?documentId=… 进入，旧路径自动 302 跳转',
]
const ai = [
  '勾选「带 PRD」「带当前页 HTML」，AI 拿到完整上下文',
  '读图找漏洞：缺失的回退路径、不一致的状态都能被指出',
  '直接改稿：改原型样式、改 PRD 正文、调整批注规则',
  '升级版专享，所有改动先预览、确认后再落库',
]

const collab = [
  { title: '评论协作', bg: '#eff6ff', color: '#2563eb',
    icon: '<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>',
    desc: '针对原型逐条评论与回复，删除分「删自己的」「删他人的」两档权限，谁说了什么有据可查。' },
  { title: 'PRD 三视图', bg: '#f5f3ff', color: '#7c3aed',
    icon: '<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>',
    desc: '预览台右侧 PRD 区可切换「阅读 / 编辑 / Markdown」，评审时改完即存，写回需求文档.md。' },
  { title: '公网只读分享', bg: '#ecfdf5', color: '#059669',
    icon: '<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8"/><polyline points="16 6 12 2 8 6"/><line x1="12" y1="2" x2="12" y2="15"/></svg>',
    desc: '加上 ?readonly=1 即生成只读链接，外部同事可看不可改；所有写接口对只读请求返回 403。',
    code: 'https://pm.你的域名/prototype-preview.html?documentId=…&readonly=1' },
]

const steps = [
  { t: '上传 / 关联原型', d: '拖入 HTML 或粘贴 Axure 链接，挂到对应需求文档下。' },
  { t: '标注数字气泡', d: '用 YAML 写 selector / precondition / rules，预览台注入气泡。' },
  { t: 'AI 读图改稿', d: '带 PRD 与当前页 HTML 与 AI 对话，定位问题、直接改稿。' },
  { t: '分享并定稿', d: '生成只读链接邀请评审，结论写回 PRD，需求随迭代推进。' },
]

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
.pp-page { background: #fff; }

/* ===== HERO ===== */
.pp-hero { position: relative; padding: 150px 0 96px; background: var(--gray-900); overflow: hidden; }
.pp-hero-bg {
  position: absolute; inset: 0; z-index: 0;
  background:
    radial-gradient(ellipse 65% 50% at 22% 30%, rgba(124,58,237,.5) 0%, transparent 60%),
    radial-gradient(ellipse 55% 45% at 82% 28%, rgba(37,99,235,.42) 0%, transparent 55%),
    radial-gradient(ellipse 50% 40% at 60% 100%, rgba(16,185,129,.18) 0%, transparent 60%),
    var(--gray-900);
}
.pp-hero-grid {
  position: absolute; inset: 0; z-index: 1; opacity: .1;
  background-image: radial-gradient(circle, rgba(255,255,255,.8) 1px, transparent 1px);
  background-size: 40px 40px;
}
.pp-hero-orb { position: absolute; border-radius: 50%; filter: blur(64px); z-index: 1; }
.pp-hero-orb-1 { width: 480px; height: 480px; background: rgba(124,58,237,.22); top: -130px; left: -120px; }
.pp-hero-orb-2 { width: 360px; height: 360px; background: rgba(37,99,235,.2); top: 40px; right: -90px; }
.pp-hero-inner { position: relative; z-index: 10; }
.pp-hero-copy { max-width: 800px; }
.pp-hero-badge {
  display: inline-flex; align-items: center; gap: 8px;
  background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.15);
  border-radius: 99px; padding: 7px 16px; font-size: 13px; color: rgba(255,255,255,.85); margin-bottom: 26px;
}
.pp-hero-badge-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--accent-400); }
.pp-hero-title { font-size: clamp(34px, 5vw, 58px); font-weight: 900; line-height: 1.1; letter-spacing: -.04em; color: #fff; margin-bottom: 22px; }
.pp-hero-sub { font-size: clamp(16px, 1.5vw, 18.5px); line-height: 1.75; color: rgba(255,255,255,.66); max-width: 680px; margin-bottom: 36px; }
.pp-hero-sub strong { color: rgba(255,255,255,.96); font-weight: 600; }
.pp-hero-actions { display: flex; flex-wrap: wrap; gap: 14px; margin-bottom: 30px; }
.pp-hero-tags { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; font-size: 13.5px; color: rgba(255,255,255,.55); }
.pp-hero-tags i { width: 4px; height: 4px; border-radius: 50%; background: rgba(255,255,255,.3); }

/* ===== SECTION ===== */
.pp-section { padding: 96px 0; }
.pp-section--alt { background: var(--gray-50); }

/* ===== ANATOMY app mock ===== */
.pp-anatomy { max-width: 1080px; margin: 0 auto; }
.pp-app {
  border-radius: var(--radius-2xl); overflow: hidden;
  border: 1px solid var(--gray-200); background: #fff; box-shadow: var(--shadow-xl);
}
.pp-app__top {
  display: flex; align-items: center; gap: 14px;
  padding: 12px 18px; background: var(--gray-50); border-bottom: 1px solid var(--gray-200);
  font-size: 13px;
}
.pp-app__title { font-weight: 700; color: var(--gray-900); }
.pp-app__sub { color: var(--gray-500); }
.pp-app__ai-pill {
  margin-left: auto; display: inline-flex; align-items: center; gap: 7px;
  background: var(--primary-600); color: #fff; padding: 5px 12px; border-radius: 99px; font-size: 12px; font-weight: 600;
}
.pp-app__ai-pill i { width: 7px; height: 7px; border-radius: 50%; background: #fff; }
.pp-app__body { display: grid; grid-template-columns: 200px 1fr 230px; min-height: 360px; }

.pp-zone { position: relative; }
.pp-zone[data-z]::before {
  content: attr(data-z); position: absolute; top: 8px; left: 8px; z-index: 5;
  width: 20px; height: 20px; border-radius: 6px;
  background: var(--gray-900); color: #fff; font-size: 11px; font-weight: 700;
  display: flex; align-items: center; justify-content: center;
}

/* ① list */
.pp-list { border-right: 1px solid var(--gray-200); padding: 30px 10px 12px; background: #fff; }
.pp-list__tabs { display: flex; gap: 8px; padding: 0 4px 10px; font-size: 12px; color: var(--gray-400); flex-wrap: wrap; }
.pp-list__tabs .is-on { color: var(--primary-600); font-weight: 700; border-bottom: 2px solid var(--primary-600); padding-bottom: 2px; }
.pp-list__item { padding: 8px 10px; border-radius: 8px; margin-bottom: 5px; border: 1px solid transparent; }
.pp-list__item.is-on { background: var(--primary-50); border-color: var(--primary-200); }
.pp-list__name { font-size: 12px; font-weight: 600; color: var(--gray-800); line-height: 1.4; }
.pp-list__file { font-size: 10.5px; color: var(--gray-400); margin-top: 2px; word-break: break-all; }
.pp-list__add { margin-top: 8px; text-align: center; padding: 8px; border-radius: 8px; background: var(--primary-600); color: #fff; font-size: 12px; font-weight: 600; }

/* ② canvas */
.pp-canvas { padding: 34px 26px 24px; background: var(--gray-50); display: flex; align-items: flex-start; justify-content: center; }
.pp-card { width: 100%; max-width: 420px; background: #fff; border: 1px solid var(--gray-200); border-radius: var(--radius-lg); padding: 22px 22px 20px; box-shadow: var(--shadow-md); }
.pp-card__check { width: 46px; height: 46px; margin: 0 auto 12px; border-radius: 50%; background: var(--accent-50); color: var(--accent-600); display: flex; align-items: center; justify-content: center; font-size: 22px; }
.pp-card__h { text-align: center; font-size: 17px; font-weight: 800; color: var(--gray-900); }
.pp-req { display: inline-block; margin-left: 6px; font-size: 10px; font-weight: 700; color: var(--warning); background: #fff7ed; border: 1px solid #fed7aa; padding: 1px 6px; border-radius: 5px; vertical-align: middle; }
.pp-card__sub { text-align: center; font-size: 12px; color: var(--gray-400); margin: 4px 0 14px; }
.pp-card__divider { font-size: 12px; font-weight: 700; color: var(--gray-700); border-bottom: 1px solid var(--gray-100); padding-bottom: 8px; margin-bottom: 4px; }
.pp-card__row { position: relative; display: flex; align-items: center; gap: 8px; padding: 9px 2px; font-size: 12.5px; border-bottom: 1px solid var(--gray-100); }
.pp-card__row span:first-of-type:not(.pp-new) { color: var(--gray-500); }
.pp-card__row b { margin-left: auto; color: var(--gray-800); font-weight: 600; }
.pp-card__row--hl { background: linear-gradient(90deg, rgba(37,99,235,.06), transparent); margin: 0 -6px; padding-left: 8px; padding-right: 8px; border-radius: 6px; }
.pp-new { font-size: 9px; font-weight: 800; color: #fff; background: var(--primary-600); padding: 1px 5px; border-radius: 4px; }
.pp-rand { color: var(--primary-600) !important; }
.pp-bub {
  position: absolute; right: -10px; top: 50%; transform: translateY(-50%);
  width: 20px; height: 20px; border-radius: 50%; background: var(--warning); color: #fff;
  font-size: 11px; font-weight: 800; display: flex; align-items: center; justify-content: center;
  box-shadow: 0 2px 8px rgba(245,158,11,.45); border: 2px solid #fff;
}
.pp-card__btns { display: flex; gap: 10px; margin-top: 16px; }
.pp-card__btn { flex: 1; text-align: center; padding: 9px; border-radius: 8px; font-size: 12px; font-weight: 600; border: 1px solid var(--gray-200); color: var(--gray-600); }
.pp-card__btn--p { background: var(--primary-600); color: #fff; border-color: var(--primary-600); }

/* ③ ai */
.pp-ai { border-left: 1px solid var(--gray-200); padding: 30px 14px 12px; background: #fff; display: flex; flex-direction: column; gap: 10px; }
.pp-ai__head { display: flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 700; color: var(--gray-900); }
.pp-ai__head i { width: 8px; height: 8px; border-radius: 50%; background: var(--primary-600); }
.pp-ai__ctx { display: flex; gap: 6px; flex-wrap: wrap; }
.pp-ai__ctx .is-on { font-size: 10.5px; font-weight: 600; color: var(--primary-700); background: var(--primary-50); border: 1px solid var(--primary-200); padding: 3px 7px; border-radius: 6px; }
.pp-ai__msg { font-size: 12px; line-height: 1.55; padding: 9px 11px; border-radius: 10px; }
.pp-ai__msg--me { align-self: flex-end; background: var(--primary-600); color: #fff; max-width: 85%; }
.pp-ai__msg--ai { background: var(--gray-100); color: var(--gray-700); }
.pp-ai__msg code { font-size: 10.5px; background: rgba(0,0,0,.06); padding: 0 4px; border-radius: 4px; }
.pp-ai__bar { margin-top: auto; display: flex; align-items: center; gap: 8px; border: 1px solid var(--gray-200); border-radius: 10px; padding: 7px 8px 7px 11px; font-size: 11px; color: var(--gray-400); }
.pp-ai__bar b { margin-left: auto; background: var(--primary-600); color: #fff; padding: 4px 10px; border-radius: 7px; font-size: 11px; }

/* ④ legend */
.pp-app__legend { display: flex; align-items: center; gap: 18px; flex-wrap: wrap; padding: 11px 18px; background: var(--gray-50); border-top: 1px solid var(--gray-200); font-size: 11px; color: var(--gray-500); font-weight: 600; }
.pp-leg__group { display: inline-flex; align-items: center; gap: 6px; }
.pp-leg__group i { font-style: normal; background: #fff; border: 1px solid var(--gray-200); padding: 3px 9px; border-radius: 6px; color: var(--gray-500); }
.pp-leg__group i.is-on { background: var(--primary-600); border-color: var(--primary-600); color: #fff; }
.pp-leg__right { margin-left: auto; display: inline-flex; align-items: center; gap: 8px; }
.pp-chg { font-style: normal; font-size: 10px; color: #be185d; background: #fce7f3; border: 1px solid #fbcfe8; padding: 1px 6px; border-radius: 5px; }

/* notes under app */
.pp-anatomy__notes { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; margin-top: 30px; }
.pp-note { display: flex; gap: 12px; }
.pp-note__n { flex: none; width: 26px; height: 26px; border-radius: 8px; background: var(--gray-900); color: #fff; font-weight: 800; font-size: 13px; display: flex; align-items: center; justify-content: center; }
.pp-note__t { font-size: 14px; font-weight: 700; color: var(--gray-900); margin-bottom: 3px; }
.pp-note__d { font-size: 12.5px; line-height: 1.55; color: var(--gray-500); }

/* ===== FEATURE ROWS ===== */
.pp-feat { display: flex; flex-direction: column; gap: 64px; }
.pp-feat-row { display: grid; grid-template-columns: 1fr 1fr; gap: 56px; align-items: center; }
.pp-feat-row--rev .pp-feat-copy { order: 2; }
.pp-feat-kicker { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .08em; color: var(--primary-600); margin-bottom: 12px; }
.pp-feat-h { font-size: 24px; font-weight: 800; color: var(--gray-900); line-height: 1.3; letter-spacing: -.02em; }
.pp-feat-p { font-size: 15.5px; line-height: 1.75; color: var(--gray-600); margin-top: 14px; }
.pp-feat-p code, .pp-feat-list code { font-size: 13px; background: var(--gray-100); color: var(--primary-700); padding: 1px 6px; border-radius: 5px; }
.pp-feat-list { margin-top: 18px; display: flex; flex-direction: column; gap: 11px; }
.pp-feat-list li { display: flex; gap: 10px; font-size: 14.5px; line-height: 1.5; color: var(--gray-700); }
.pp-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--primary-500); margin-top: 7px; }
.pp-tags { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 20px; }
.pp-tag { font-size: 12.5px; font-weight: 600; color: var(--gray-600); background: var(--gray-100); border: 1px solid var(--gray-200); padding: 5px 11px; border-radius: 99px; }
.pp-tag--chg { color: #be185d; background: #fce7f3; border-color: #fbcfe8; }

.pp-feat-art { background: #fff; border: 1px solid var(--gray-200); border-radius: var(--radius-xl); padding: 22px; box-shadow: var(--shadow-lg); }

.pp-mini-list { display: flex; flex-direction: column; gap: 7px; }
.pp-mini-row { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 10px; border: 1px solid var(--gray-200); }
.pp-mini-row.is-on { background: var(--primary-50); border-color: var(--primary-300); }
.pp-mini-ico { font-size: 14px; }
.pp-mini-name { font-size: 13px; font-weight: 600; color: var(--gray-800); }
.pp-mini-add { margin-top: 4px; text-align: center; padding: 10px; border: 1px dashed var(--gray-300); border-radius: 10px; font-size: 12.5px; color: var(--gray-500); }

.pp-yaml { font-family: 'SF Mono', ui-monospace, Menlo, Consolas, monospace; font-size: 12.5px; line-height: 1.7; background: var(--gray-900); color: rgba(255,255,255,.85); border-radius: var(--radius-lg); padding: 18px 20px; overflow-x: auto; margin: 0; }
.pp-yaml .l { display: block; white-space: pre; }
.pp-yaml .k { color: #60a5fa; }
.pp-yaml .s { color: #34d399; }
.pp-yaml .c { color: #f472b6; }

.pp-chat { display: flex; flex-direction: column; gap: 10px; }
.pp-chat__ctx { display: flex; gap: 6px; }
.pp-chat__ctx span { font-size: 11px; font-weight: 600; color: var(--primary-700); background: var(--primary-50); border: 1px solid var(--primary-200); padding: 3px 8px; border-radius: 6px; }
.pp-chat__me { align-self: flex-end; background: var(--primary-600); color: #fff; font-size: 13px; padding: 9px 13px; border-radius: 12px; max-width: 80%; }
.pp-chat__ai { display: flex; gap: 9px; background: var(--gray-100); border-radius: 12px; padding: 11px 13px; }
.pp-chat__ai i { flex: none; width: 9px; height: 9px; border-radius: 50%; background: var(--primary-600); margin-top: 4px; }
.pp-chat__ai div { font-size: 13px; line-height: 1.6; color: var(--gray-700); }
.pp-chat__ai code { font-size: 11.5px; background: rgba(0,0,0,.07); padding: 0 4px; border-radius: 4px; }
.pp-chat__ops { display: flex; gap: 8px; }
.pp-chat__ops span { font-size: 12px; font-weight: 600; color: var(--gray-600); border: 1px solid var(--gray-200); padding: 6px 12px; border-radius: 8px; }
.pp-chat__ops .is-p { background: var(--primary-600); color: #fff; border-color: var(--primary-600); }

.pp-legend-demo { display: flex; flex-direction: column; gap: 14px; padding: 8px; }
.pp-leg-line { display: flex; align-items: center; gap: 9px; }
.pp-leg-k { font-size: 11px; font-weight: 800; letter-spacing: .06em; color: var(--gray-400); width: 56px; }
.pp-leg-line i { font-style: normal; font-size: 13px; font-weight: 600; color: var(--gray-500); background: #fff; border: 1px solid var(--gray-200); padding: 6px 16px; border-radius: 8px; }
.pp-leg-line i.is-on { background: var(--primary-600); border-color: var(--primary-600); color: #fff; }
.pp-leg-foot { display: flex; gap: 10px; padding-top: 6px; border-top: 1px dashed var(--gray-200); }

/* ===== GRID3 ===== */
.pp-grid3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 22px; }
.pp-card3 { background: #fff; border: 1px solid var(--gray-200); border-radius: var(--radius-xl); padding: 26px 24px; transition: all .2s; }
.pp-card3:hover { transform: translateY(-3px); box-shadow: var(--shadow-lg); border-color: var(--primary-200); }
.pp-card3__ico { width: 48px; height: 48px; border-radius: 12px; display: flex; align-items: center; justify-content: center; margin-bottom: 16px; }
.pp-card3__t { font-size: 17px; font-weight: 700; color: var(--gray-900); margin-bottom: 8px; }
.pp-card3__d { font-size: 14px; line-height: 1.65; color: var(--gray-600); }
.pp-card3__code { display: block; margin-top: 14px; font-size: 11.5px; word-break: break-all; background: var(--gray-50); border: 1px solid var(--gray-200); border-radius: 8px; padding: 9px 11px; color: var(--gray-600); }

/* ===== STEPS ===== */
.pp-steps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 20px; }
.pp-step { background: #fff; border: 1px solid var(--gray-200); border-radius: var(--radius-xl); padding: 26px 22px; }
.pp-step__n { width: 38px; height: 38px; border-radius: 11px; background: linear-gradient(135deg, var(--primary-600), #0ea5e9); color: #fff; font-weight: 800; font-size: 17px; display: flex; align-items: center; justify-content: center; margin-bottom: 16px; }
.pp-step__t { font-size: 16px; font-weight: 700; color: var(--gray-900); margin-bottom: 7px; }
.pp-step__d { font-size: 13.5px; line-height: 1.6; color: var(--gray-500); }

/* ===== CTA ===== */
.pp-cta-section { padding: 40px 0 110px; }
.pp-cta { position: relative; border-radius: var(--radius-3xl); overflow: hidden; padding: 72px 40px; text-align: center; }
.pp-cta__bg { position: absolute; inset: 0; background: radial-gradient(ellipse 60% 80% at 30% 20%, rgba(124,58,237,.55), transparent 60%), radial-gradient(ellipse 60% 80% at 80% 80%, rgba(37,99,235,.5), transparent 60%), var(--gray-900); }
.pp-cta__content { position: relative; z-index: 2; }
.pp-cta__title { font-size: clamp(26px, 3.4vw, 40px); font-weight: 900; color: #fff; letter-spacing: -.03em; }
.pp-cta__sub { font-size: 16px; color: rgba(255,255,255,.65); margin: 14px 0 32px; }
.pp-cta__actions { display: flex; gap: 14px; justify-content: center; flex-wrap: wrap; }

/* ===== RESPONSIVE ===== */
@media (max-width: 980px) {
  .pp-app__body { grid-template-columns: 1fr; }
  .pp-list, .pp-ai { border: none; border-bottom: 1px solid var(--gray-200); }
  .pp-anatomy__notes { grid-template-columns: repeat(2, 1fr); }
  .pp-feat-row { grid-template-columns: 1fr; gap: 28px; }
  .pp-feat-row--rev .pp-feat-copy { order: 0; }
  .pp-grid3, .pp-steps { grid-template-columns: 1fr 1fr; }
}
@media (max-width: 600px) {
  .pp-anatomy__notes, .pp-grid3, .pp-steps { grid-template-columns: 1fr; }
  .pp-hero { padding: 120px 0 72px; }
}
</style>
