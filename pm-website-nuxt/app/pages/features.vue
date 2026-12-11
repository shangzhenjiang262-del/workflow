<template>
  <div class="features-page">
    <!-- ====== HERO ====== -->
    <section class="fp-hero">
      <div class="fp-hero-bg"></div>
      <div class="fp-hero-grid"></div>
      <div class="fp-hero-orb fp-hero-orb-1"></div>
      <div class="fp-hero-orb fp-hero-orb-2 float"></div>

      <div class="fp-hero-inner">
        <div class="fp-hero-badge anim-fade-in">
          <span class="fp-hero-badge-dot pulse"></span>
          产品功能总览 · v0.1
        </div>
        <h1 class="fp-hero-title anim-fade-up delay-1">
          覆盖产品需求全流程的
          <span class="grad-text">能力矩阵</span>
        </h1>
        <p class="fp-hero-sub anim-fade-up delay-2">
          从 PRD 撰写、需求池排期，到原型预览、AI 评审与 MCP 集成 ——
          <strong>一个工作台</strong>沉淀团队的需求语境，让评审、对齐与交付不再散落。
        </p>

        <div class="fp-anchor-bar anim-fade-up delay-3">
          <a v-for="anchor in anchors" :key="anchor.id" :href="`#${anchor.id}`" class="fp-anchor">
            <span class="fp-anchor-icon" v-html="anchor.icon"></span>
            {{ anchor.label }}
          </a>
        </div>
      </div>
    </section>

    <!-- ====== 9 模块矩阵 ====== -->
    <section class="fp-section fp-section--matrix">
      <div class="container">
        <div class="section-header reveal">
          <div class="overline">功能矩阵</div>
          <h2 class="h2" style="color:var(--gray-900)">9 大模块，串起需求全生命周期</h2>
          <p class="lead" style="margin-top:14px">点击任意模块跳转至下方对应深度介绍，了解具体能力与典型场景。</p>
        </div>

        <div class="fp-matrix">
          <a
            v-for="(card, i) in matrixCards"
            :key="card.title"
            :href="card.anchor"
            class="fp-matrix-card reveal"
            :class="`delay-${(i % 3) + 1}`"
          >
            <div class="fp-matrix-card__icon" :style="{ background: card.iconBg, color: card.iconColor }" v-html="card.icon"></div>
            <div class="fp-matrix-card__title">{{ card.title }}</div>
            <div class="fp-matrix-card__desc">{{ card.desc }}</div>
            <span class="fp-matrix-card__more">查看详情 →</span>
          </a>
        </div>
      </div>
    </section>

    <!-- ====== 1. 需求文档 ====== -->
    <section id="prd" class="fp-section fp-section--alt">
      <div class="container">
        <div class="fp-detail">
          <div class="fp-detail__copy reveal">
            <div class="overline">模块 01 · 需求文档</div>
            <h2 class="h2" style="color:var(--gray-900);margin-top:12px;">PRD 协作：从草稿到上线，状态自动跟随</h2>
            <p class="body-lg" style="margin-top:18px;">
              Markdown 编辑器搭配章节模板，把 <strong>所属业务、需求背景、页面清单、原型与批注索引</strong>
              结构化沉淀；草稿、已完成、已上线三态在迭代推进时自动联动，告别"评审完了但需求池还停留在原状"的尴尬。
            </p>
            <ul class="fp-bullets">
              <li v-for="item in prdItems" :key="item">
                <span class="fp-bullet-dot"></span>{{ item }}
              </li>
            </ul>
            <div class="fp-detail-tags">
              <span class="fp-tag" v-for="t in prdTags" :key="t">{{ t }}</span>
            </div>
          </div>

          <!-- PRD mockup -->
          <div class="fp-mockup reveal">
            <div class="fp-mockup__head">
              <div class="fp-mockup__dots">
                <span style="background:#ff5f57;"></span>
                <span style="background:#febc2e;"></span>
                <span style="background:#28c840;"></span>
              </div>
              <span class="fp-mockup__path">需求文档 / 动态不限量优化</span>
            </div>
            <div class="fp-mockup__body fp-mockup__body--prd">
              <div class="fp-prd-meta">
                <span class="fp-prd-status fp-prd-status--draft">草稿</span>
                <span class="fp-prd-iter">v2.0.2 · OkeyProxy</span>
              </div>
              <div class="fp-prd-h1">动态不限量优化</div>
              <div class="fp-prd-h2"># 1. 所属业务</div>
              <div class="fp-prd-row">OkeyProxy · 动态住宅 IP</div>
              <div class="fp-prd-h2"># 2. 需求背景</div>
              <div class="fp-prd-skeleton"></div>
              <div class="fp-prd-skeleton" style="width:78%"></div>
              <div class="fp-prd-h2"># 5. 页面清单</div>
              <div class="fp-prd-table">
                <div class="fp-prd-tr"><span>结算页 v2</span><span class="fp-prd-tg">P0</span></div>
                <div class="fp-prd-tr"><span>余额提示弹窗</span><span class="fp-prd-tg fp-prd-tg--alt">P1</span></div>
              </div>
              <div class="fp-prd-h2"># 9. 原型与批注索引</div>
              <div class="fp-prd-chip-row">
                <span class="fp-prd-chip">📄 settlement.html</span>
                <span class="fp-prd-chip">🔗 Axure 云端</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== 2. 需求池 ====== -->
    <section id="pool" class="fp-section">
      <div class="container">
        <div class="fp-detail fp-detail--reverse">
          <div class="fp-detail__copy reveal">
            <div class="overline">模块 02 · 需求池</div>
            <h2 class="h2" style="color:var(--gray-900);margin-top:12px;">9 态需求池：业务、客服、研发的统一收口</h2>
            <p class="body-lg" style="margin-top:18px;">
              把散落在群聊、表格、工单里的"想法"汇集到一处。
              <strong>已接受、规划中、已纳入、需求设计中、进入开发、已上线、暂时挂起、已拒绝、其他方式已解决</strong>
              九态明确闭环，每一次状态变更都可以反向追溯触发源。
            </p>
            <ul class="fp-bullets">
              <li v-for="item in poolItems" :key="item">
                <span class="fp-bullet-dot"></span>{{ item }}
              </li>
            </ul>
          </div>

          <div class="fp-mockup reveal">
            <div class="fp-mockup__head">
              <div class="fp-mockup__dots">
                <span style="background:#ff5f57;"></span>
                <span style="background:#febc2e;"></span>
                <span style="background:#28c840;"></span>
              </div>
              <span class="fp-mockup__path">需求池 · OkeyProxy</span>
            </div>
            <div class="fp-mockup__body fp-mockup__body--pool">
              <div class="fp-pool-filter">
                <span class="fp-pool-chip is-on">全部 86</span>
                <span class="fp-pool-chip">已接受 12</span>
                <span class="fp-pool-chip">需求设计中 7</span>
                <span class="fp-pool-chip">进入开发 5</span>
                <span class="fp-pool-chip">已上线 10</span>
              </div>
              <div class="fp-pool-list">
                <div class="fp-pool-item" v-for="row in poolRows" :key="row.title">
                  <span class="fp-pool-pri" :class="`fp-pool-pri--${row.priKey}`">{{ row.pri }}</span>
                  <div class="fp-pool-main">
                    <div class="fp-pool-title">{{ row.title }}</div>
                    <div class="fp-pool-meta">{{ row.line }} · {{ row.source }}</div>
                  </div>
                  <span class="fp-pool-status" :class="`fp-pool-status--${row.statusKey}`">{{ row.status }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== 3. 产品线 & 迭代 ====== -->
    <section id="iter" class="fp-section fp-section--alt">
      <div class="container">
        <div class="fp-detail">
          <div class="fp-detail__copy reveal">
            <div class="overline">模块 03 · 产品线 & 迭代看板</div>
            <h2 class="h2" style="color:var(--gray-900);margin-top:12px;">多产品线并行，迭代节奏一眼可见</h2>
            <p class="body-lg" style="margin-top:18px;">
              一套工作台同时管理 <strong>OkeyProxy、GloryCloud、ipglobal-admin-web</strong>
              等多条产品线；迭代以泳道呈现，按 <em>规划中 → 设计中 → 排期中 → 开发中 → 测试中 → 已上线</em> 线性推进，
              每个迭代下挂载需求文档与关联需求条目。
            </p>
            <ul class="fp-bullets">
              <li v-for="item in iterItems" :key="item">
                <span class="fp-bullet-dot"></span>{{ item }}
              </li>
            </ul>
          </div>

          <div class="fp-mockup reveal">
            <div class="fp-mockup__head">
              <div class="fp-mockup__dots">
                <span style="background:#ff5f57;"></span>
                <span style="background:#febc2e;"></span>
                <span style="background:#28c840;"></span>
              </div>
              <span class="fp-mockup__path">迭代看板</span>
            </div>
            <div class="fp-mockup__body fp-mockup__body--iter">
              <div class="fp-iter-col" v-for="col in iterCols" :key="col.name" :class="`fp-iter-col--${col.tone}`">
                <div class="fp-iter-col__head">
                  <span class="fp-iter-col__name">{{ col.name }}</span>
                  <span class="fp-iter-col__count">{{ col.docs.length }}</span>
                </div>
                <div class="fp-iter-card" v-for="d in col.docs" :key="d.title">
                  <div class="fp-iter-card__title">{{ d.title }}</div>
                  <div class="fp-iter-card__meta">
                    <span class="fp-iter-card__line">{{ d.line }}</span>
                    <span class="fp-iter-card__pri" :class="`fp-iter-card__pri--${d.priKey}`">{{ d.pri }}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== 4. 原型预览台 + AI 助手 ====== -->
    <section id="preview" class="fp-section">
      <div class="container">
        <div class="fp-detail fp-detail--reverse">
          <div class="fp-detail__copy reveal">
            <div class="overline">模块 04 · 原型预览台 + AI 助手</div>
            <h2 class="h2" style="color:var(--gray-900);margin-top:12px;">原型批注 + AI 评审，把会议时间还给团队</h2>
            <p class="body-lg" style="margin-top:18px;">
              上传 HTML 原型或粘贴云端 Axure 链接，预览台会在 iframe 中注入
              <strong>数字气泡批注</strong>（YAML 结构含 id / selector / label / entry / precondition / rules）。
              升级版用户可开启 <strong>AI 助手</strong>，对原型阅读、PRD 提问、批注调整提供建议。
            </p>
            <ul class="fp-bullets">
              <li v-for="item in previewItems" :key="item">
                <span class="fp-bullet-dot"></span>{{ item }}
              </li>
            </ul>
            <div class="fp-detail-tags">
              <span class="fp-tag fp-tag--ai">AI 助手</span>
              <span class="fp-tag">YAML 批注</span>
              <span class="fp-tag">公网只读分享</span>
              <span class="fp-tag">iframe 嵌入</span>
            </div>
          </div>

          <div class="fp-mockup reveal">
            <div class="fp-mockup__head">
              <div class="fp-mockup__dots">
                <span style="background:#ff5f57;"></span>
                <span style="background:#febc2e;"></span>
                <span style="background:#28c840;"></span>
              </div>
              <span class="fp-mockup__path">prototype-preview.html?documentId=…</span>
            </div>
            <div class="fp-mockup__body fp-mockup__body--preview">
              <!-- 模拟原型 + 数字气泡 -->
              <div class="fp-prev-canvas">
                <div class="fp-prev-frame">
                  <div class="fp-prev-frame__bar"></div>
                  <div class="fp-prev-frame__row"></div>
                  <div class="fp-prev-frame__btn"></div>
                  <span class="fp-prev-bubble fp-prev-bubble--1">1</span>
                  <span class="fp-prev-bubble fp-prev-bubble--2">2</span>
                  <span class="fp-prev-bubble fp-prev-bubble--3">3</span>
                </div>
              </div>
              <!-- AI 助手 sidebar -->
              <div class="fp-prev-ai">
                <div class="fp-prev-ai__head">
                  <span class="fp-prev-ai__dot pulse"></span>
                  AI 助手 · 升级版
                </div>
                <div class="fp-prev-ai__msg">
                  「动态不限量优化」缺少结算失败的回退路径，建议在批注 #2 增加
                  <em>余额不足 → 引导充值</em> 的规则。
                </div>
                <div class="fp-prev-ai__actions">
                  <span class="fp-prev-ai__btn fp-prev-ai__btn--primary">应用到批注</span>
                  <span class="fp-prev-ai__btn">继续追问</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== 5. 状态联动机制 ====== -->
    <section id="flow" class="fp-section fp-section--alt">
      <div class="container">
        <div class="section-header reveal">
          <div class="overline">模块 05 · 状态联动机制</div>
          <h2 class="h2" style="color:var(--gray-900)">三类对象、四条规则，半自动级联零漏改</h2>
          <p class="lead" style="margin-top:14px;">
            <strong>需求 / 需求文档 / 迭代</strong> 各有独立状态机；关键节点弹出"将被影响"清单，确认后再入库——
            不会因为忘改一个状态导致看板与现实失同步。
          </p>
        </div>

        <div class="fp-flow-rules">
          <div class="fp-flow-rule reveal" v-for="(rule, i) in flowRules" :key="rule.title" :class="`delay-${(i % 4) + 1}`">
            <div class="fp-flow-rule__num" :style="{ background: rule.color }">{{ i + 1 }}</div>
            <div class="fp-flow-rule__title">{{ rule.title }}</div>
            <div class="fp-flow-rule__chain">
              <span class="fp-flow-chip" :data-tone="rule.from.tone">{{ rule.from.text }}</span>
              <span class="fp-flow-arrow">⟶</span>
              <span class="fp-flow-chip" :data-tone="rule.to.tone">{{ rule.to.text }}</span>
            </div>
            <div class="fp-flow-rule__hint">{{ rule.hint }}</div>
          </div>
        </div>

        <div class="fp-flow-footnote reveal">
          所有联动均为 <b>半自动</b>：先弹"将被影响"清单 → 用户确认 → 入库；终态 / 挂起需求会被自动拦截，不会被加入新文档。
        </div>
      </div>
    </section>

    <!-- ====== 6. 知识库 & 竞品 ====== -->
    <section id="kb" class="fp-section">
      <div class="container">
        <div class="fp-detail">
          <div class="fp-detail__copy reveal">
            <div class="overline">模块 06 · 知识库 & 竞品分析</div>
            <h2 class="h2" style="color:var(--gray-900);margin-top:12px;">沉淀产品语境，让新人也能写得出第一份 PRD</h2>
            <p class="body-lg" style="margin-top:18px;">
              按产品线归档 <strong>参考基线、需求背景、竞品截图与对比维度</strong>；
              新需求评审时一键引用，新人入职后能直接用已沉淀的素材完成第一份 PRD。
            </p>
            <ul class="fp-bullets">
              <li v-for="item in kbItems" :key="item">
                <span class="fp-bullet-dot"></span>{{ item }}
              </li>
            </ul>
          </div>

          <div class="fp-mockup reveal">
            <div class="fp-mockup__head">
              <div class="fp-mockup__dots">
                <span style="background:#ff5f57;"></span>
                <span style="background:#febc2e;"></span>
                <span style="background:#28c840;"></span>
              </div>
              <span class="fp-mockup__path">知识库 / OkeyProxy</span>
            </div>
            <div class="fp-mockup__body fp-mockup__body--kb">
              <div class="fp-kb-side">
                <div class="fp-kb-side__title">产品线</div>
                <div class="fp-kb-side__item is-on">OkeyProxy</div>
                <div class="fp-kb-side__item">GloryCloud</div>
                <div class="fp-kb-side__item">ipglobal-admin</div>
                <div class="fp-kb-side__title" style="margin-top:14px;">分类</div>
                <div class="fp-kb-side__item">参考基线 12</div>
                <div class="fp-kb-side__item">竞品分析 8</div>
                <div class="fp-kb-side__item">用户访谈 5</div>
              </div>
              <div class="fp-kb-main">
                <div class="fp-kb-card" v-for="k in kbCards" :key="k.title">
                  <div class="fp-kb-card__icon" :style="{ background: k.bg }">{{ k.emoji }}</div>
                  <div class="fp-kb-card__body">
                    <div class="fp-kb-card__title">{{ k.title }}</div>
                    <div class="fp-kb-card__meta">{{ k.meta }}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== 7. MCP 集成 ====== -->
    <section id="mcp" class="fp-section fp-section--dark">
      <div class="fp-dark-bg"></div>
      <div class="container fp-dark-inner">
        <div class="section-header reveal" style="margin-bottom:48px;">
          <div class="overline" style="color:var(--accent-400);">模块 07 · MCP 集成</div>
          <h2 class="h2" style="color:#fff;">在 Cursor / Claude 里，直接调用你的需求库</h2>
          <p class="lead" style="color:rgba(255,255,255,.55);margin-top:14px;max-width:640px;margin-left:auto;margin-right:auto;">
            通过 MCP Server，把工作台的 PRD、需求池、知识库暴露给 AI 编辑器；研发写代码时可直接询问"这个需求的验收标准是什么"。
          </p>
        </div>

        <div class="fp-mcp-grid">
          <div class="fp-mcp-card reveal" v-for="(m, i) in mcpCards" :key="m.title" :class="`delay-${(i % 3) + 1}`">
            <div class="fp-mcp-card__num">0{{ i + 1 }}</div>
            <div class="fp-mcp-card__title">{{ m.title }}</div>
            <div class="fp-mcp-card__desc">{{ m.desc }}</div>
            <code class="fp-mcp-card__code">{{ m.cmd }}</code>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== 8. 子账号 & 团队权限 ====== -->
    <section id="tenant" class="fp-section">
      <div class="container">
        <!-- 8.1 概览 + 团队成员 mockup -->
        <div class="fp-detail">
          <div class="fp-detail__copy reveal">
            <div class="overline">模块 08 · 子账号 & 团队权限</div>
            <h2 class="h2" style="color:var(--gray-900);margin-top:12px;">
              1 主 + 10 子，权限细到「能不能删别人的评论」
            </h2>
            <p class="body-lg" style="margin-top:18px;">
              专业版主账号可挂载 <strong>最多 10 个子账号</strong>，共享同一份 prd / reference 目录与需求库。
              成员的权限可以按
              <strong>30+ 个叶节点</strong>逐项授予 —— 评审、AI 助手、批注、原型上传、知识库下载，
              每一类操作都能独立开关，避免"开一个权限就开一片"。
            </p>
            <ul class="fp-bullets">
              <li v-for="item in tenantHero" :key="item">
                <span class="fp-bullet-dot"></span>{{ item }}
              </li>
            </ul>
            <div class="fp-detail-tags">
              <span class="fp-tag">最多 10 子账号</span>
              <span class="fp-tag">30+ 权限节点</span>
              <span class="fp-tag">3 预设模板</span>
              <span class="fp-tag fp-tag--ai">邀请链接 24h</span>
              <span class="fp-tag">微信 SSO 入团</span>
            </div>
          </div>

          <!-- 团队成员管理 mockup -->
          <div class="fp-mockup reveal">
            <div class="fp-mockup__head">
              <div class="fp-mockup__dots">
                <span style="background:#ff5f57;"></span>
                <span style="background:#febc2e;"></span>
                <span style="background:#28c840;"></span>
              </div>
              <span class="fp-mockup__path">工作台 / 团队账号</span>
            </div>
            <div class="fp-mockup__body fp-mockup__body--team">
              <div class="fp-team-bar">
                <span class="fp-team-bar__title">团队成员</span>
                <span class="fp-team-bar__count">{{ teamMembers.length }} / 10</span>
                <span class="fp-team-bar__btn">+ 添加子账号</span>
              </div>

              <div class="fp-team-row fp-team-row--head">
                <span>登录账号</span>
                <span>权限</span>
                <span>状态</span>
                <span>操作</span>
              </div>

              <div class="fp-team-row" v-for="m in teamMembers" :key="m.account">
                <div class="fp-team-account">
                  <div class="fp-team-avatar" :style="{ background: m.avatarBg }">{{ m.initial }}</div>
                  <div>
                    <div class="fp-team-name">{{ m.account }}</div>
                    <div class="fp-team-meta">{{ m.name }}</div>
                  </div>
                </div>
                <div class="fp-team-perm">
                  <span class="fp-team-perm__tag" :class="`fp-team-perm__tag--${m.tplKey}`">{{ m.tpl }}</span>
                  <span class="fp-team-perm__count">{{ m.permCount }} 项</span>
                </div>
                <div>
                  <span class="fp-team-status" :class="`fp-team-status--${m.statusKey}`">
                    <i class="fp-team-status__dot"></i>{{ m.status }}
                  </span>
                </div>
                <div class="fp-team-actions">
                  <span class="fp-team-link">编辑</span>
                  <span class="fp-team-link fp-team-link--warn">{{ m.statusKey === 'active' ? '禁用' : '启用' }}</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- 8.2 三大子能力卡 -->
        <div class="fp-team-subs">
          <div class="fp-team-sub reveal" v-for="(card, i) in teamSubCards" :key="card.title" :class="`delay-${(i % 3) + 1}`">
            <div class="fp-team-sub__head">
              <span class="fp-team-sub__icon" :style="{ background: card.iconBg, color: card.iconColor }" v-html="card.icon"></span>
              <span class="fp-team-sub__title">{{ card.title }}</span>
            </div>
            <p class="fp-team-sub__desc">{{ card.desc }}</p>
            <ul class="fp-team-sub__list">
              <li v-for="point in card.points" :key="point">{{ point }}</li>
            </ul>
          </div>
        </div>

        <!-- 8.3 权限树预览 + 邀请流程 双栏 -->
        <div class="fp-team-grid">
          <!-- 左：权限树 mockup -->
          <div class="fp-perm-card reveal">
            <div class="fp-perm-card__head">
              <span class="fp-perm-card__title">权限矩阵预览</span>
              <span class="fp-perm-card__count">30+ 叶节点 · 7 大模块</span>
            </div>
            <div class="fp-perm-presets">
              <span class="fp-perm-preset" :class="{ 'is-on': perm.preset === 'viewer' }" @click="perm.preset = 'viewer'">只读协作者</span>
              <span class="fp-perm-preset" :class="{ 'is-on': perm.preset === 'editor' }" @click="perm.preset = 'editor'">产品编辑</span>
              <span class="fp-perm-preset" :class="{ 'is-on': perm.preset === 'full' }" @click="perm.preset = 'full'">全功能</span>
            </div>
            <div class="fp-perm-tree">
              <div class="fp-perm-node fp-perm-node--root" v-for="node in permTree" :key="node.label">
                <div class="fp-perm-node__head">
                  <i class="fp-perm-check" :class="`fp-perm-check--${nodeState(node)}`"></i>
                  <span class="fp-perm-node__label">{{ node.label }}</span>
                  <span class="fp-perm-node__count">{{ nodeGrantedCount(node) }} / {{ node.children.length }}</span>
                </div>
                <div class="fp-perm-children">
                  <div class="fp-perm-leaf" v-for="leaf in node.children" :key="leaf.id">
                    <i class="fp-perm-check fp-perm-check--sm" :class="`fp-perm-check--${leafGranted(leaf.id) ? 'on' : 'off'}`"></i>
                    <span>{{ leaf.label }}</span>
                  </div>
                </div>
              </div>
              <div class="fp-perm-node fp-perm-node--blocked">
                <div class="fp-perm-node__head">
                  <i class="fp-perm-check fp-perm-check--lock"></i>
                  <span class="fp-perm-node__label">MCP Key 管理</span>
                  <span class="fp-perm-node__count fp-perm-node__count--block">主账号独占</span>
                </div>
              </div>
            </div>
          </div>

          <!-- 右：邀请 4 步 -->
          <div class="fp-invite-card reveal">
            <div class="fp-invite-card__head">
              <span class="fp-invite-card__title">邀请加入团队</span>
              <span class="fp-invite-card__hint">24h 有效 · 一次性</span>
            </div>
            <div class="fp-invite-steps">
              <div class="fp-invite-step" v-for="(step, i) in inviteSteps" :key="step.title">
                <div class="fp-invite-step__num">{{ i + 1 }}</div>
                <div class="fp-invite-step__body">
                  <div class="fp-invite-step__title">{{ step.title }}</div>
                  <div class="fp-invite-step__desc">{{ step.desc }}</div>
                </div>
              </div>
            </div>
            <div class="fp-invite-link">
              <code>https://pm.你的域名/register?invite=…&expires=24h</code>
              <span class="fp-invite-link__btn">复制链接</span>
            </div>
          </div>
        </div>

        <!-- 8.4 边界与联动 -->
        <div class="fp-team-edge reveal">
          <div class="fp-team-edge__title">
            <svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>
            数据边界与套餐联动
          </div>
          <div class="fp-team-edge__list">
            <div class="fp-team-edge__item" v-for="edge in tenantEdges" :key="edge">
              {{ edge }}
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== 9. 分享 & 部署 ====== -->
    <section id="share" class="fp-section fp-section--alt">
      <div class="container">
        <div class="section-header reveal">
          <div class="overline">模块 09 · 分享与部署</div>
          <h2 class="h2" style="color:var(--gray-900)">本地 / 局域网 / 公网只读，三种模式按需切换</h2>
        </div>

        <div class="fp-share-grid">
          <div class="fp-share-card reveal" v-for="(s, i) in shareCards" :key="s.title" :class="`delay-${(i % 3) + 1}`">
            <div class="fp-share-card__tag">{{ s.tag }}</div>
            <div class="fp-share-card__title">{{ s.title }}</div>
            <div class="fp-share-card__desc">{{ s.desc }}</div>
            <div class="fp-share-card__url">
              <code>{{ s.url }}</code>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== 工作流时序 ====== -->
    <section class="fp-section">
      <div class="container">
        <div class="section-header reveal">
          <div class="overline">典型工作流</div>
          <h2 class="h2" style="color:var(--gray-900)">从一句话需求，到上线复盘</h2>
        </div>

        <div class="fp-timeline">
          <div class="fp-timeline__bar"></div>
          <div class="fp-timeline-step reveal" v-for="(step, i) in timeline" :key="step.title" :class="`delay-${(i % 5) + 1}`">
            <div class="fp-timeline-step__dot" :style="{ background: step.color }">{{ i + 1 }}</div>
            <div class="fp-timeline-step__card">
              <div class="fp-timeline-step__title">{{ step.title }}</div>
              <div class="fp-timeline-step__desc">{{ step.desc }}</div>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- ====== CTA ====== -->
    <section class="fp-cta-section">
      <div class="container">
        <div class="fp-cta reveal">
          <div class="fp-cta__bg"></div>
          <div class="fp-cta__content">
            <h2 class="fp-cta__title">现在就给团队建一个需求工作台</h2>
            <p class="fp-cta__sub">免费注册即可使用基础工作台；升级版与专业版按需开通。</p>
            <div class="fp-cta__actions">
              <NuxtLink to="/register" class="btn btn-white">免费注册</NuxtLink>
              <NuxtLink to="/pricing" class="btn btn-ghost-white">查看定价</NuxtLink>
            </div>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
useHead({
  title: '功能介绍 — 产品经理 AI 工作台',
  meta: [{ name: 'description', content: '需求文档、需求池、迭代看板、原型预览台、AI 助手、MCP 集成 —— 一站式产品经理工作台的完整功能矩阵。' }],
})

// ── 锚点导航 ──
const anchors = [
  { id: 'prd',     label: '需求文档', icon: '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>' },
  { id: 'pool',    label: '需求池',   icon: '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 6h16M4 10h16M4 14h10M4 18h6"/></svg>' },
  { id: 'iter',    label: '迭代看板', icon: '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>' },
  { id: 'preview', label: '原型预览', icon: '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>' },
  { id: 'flow',    label: '状态联动', icon: '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 12h16M14 6l6 6-6 6"/></svg>' },
  { id: 'mcp',     label: 'MCP 集成', icon: '<svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><path d="M10 7h4M7 10v4"/></svg>' },
]

// ── 9 大模块矩阵 ──
const matrixCards = [
  { title: '需求文档协作', desc: 'Markdown PRD + 章节模板 + 三态联动', anchor: '#prd',
    iconBg: '#eff6ff', iconColor: '#2563eb',
    icon: '<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>' },
  { title: '需求池管理', desc: '9 态闭环 · 多维筛选 · 反向追溯', anchor: '#pool',
    iconBg: '#ecfdf5', iconColor: '#059669',
    icon: '<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 6h16M4 10h16M4 14h10M4 18h6"/></svg>' },
  { title: '产品线 & 迭代', desc: '多产品线并行 · 迭代泳道看板', anchor: '#iter',
    iconBg: '#fef3c7', iconColor: '#d97706',
    icon: '<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>' },
  { title: '原型预览台', desc: 'HTML / Axure · 数字气泡批注 · 独立功能页', anchor: '/prototype-preview',
    iconBg: '#fce7f3', iconColor: '#be185d',
    icon: '<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>' },
  { title: 'AI 需求助手', desc: '原型解读 · PRD 提问 · 批注建议', anchor: '#preview',
    iconBg: '#f5f3ff', iconColor: '#7c3aed',
    icon: '<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/></svg>' },
  { title: '状态联动', desc: '4 条半自动级联 · 零漏改', anchor: '#flow',
    iconBg: '#fee2e2', iconColor: '#dc2626',
    icon: '<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 12h16M14 6l6 6-6 6"/></svg>' },
  { title: '知识库 & 竞品', desc: '参考基线 · 竞品档案 · 团队共享', anchor: '#kb',
    iconBg: '#fff7ed', iconColor: '#ea580c',
    icon: '<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/></svg>' },
  { title: 'MCP 集成', desc: 'Cursor / Claude 直连工作台数据', anchor: '#mcp',
    iconBg: '#e0f2fe', iconColor: '#0284c7',
    icon: '<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><path d="M10 7h4M7 10v4"/></svg>' },
  { title: '子账号 & 团队权限', desc: '1 主 + 10 子 · 30+ 权限节点 · 邀请链接', anchor: '#tenant',
    iconBg: '#f0fdf4', iconColor: '#16a34a',
    icon: '<svg width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>' },
]

// ── PRD ──
const prdItems = [
  '所属业务、需求背景、页面清单、原型与批注索引等章节自动补齐与维护',
  '保存 PRD 时同步写回 prd/{title}/需求文档.md，避免文档与工作台脱节',
  '草稿 → 已完成 单向手动切换；已上线由迭代级联触发',
  '预览台 PRD 区可切换 阅读 / 编辑 / Markdown 三种视图',
]
const prdTags = ['Markdown', '章节模板', 'PUT /api/prd/requirement-doc', '版本沉淀']

// ── 需求池 ──
const poolItems = [
  '9 个状态覆盖从提出到上线的全部路径，含 已拒绝 / 其他方式已解决 / 暂时挂起 等旁路',
  '按产品线 / 优先级 / 状态 / 来源多维筛选与排序',
  '每条需求可关联 PRD 章节，反向定位"这个改动是为了哪个需求"',
  '已上线、已拒绝、其他方式已解决为终态，会被自动拦截，不再加入新文档',
]
const poolRows = [
  { title: '动态不限量优化',     line: 'OkeyProxy',  source: '业务',  pri: 'P0', priKey: 'p0', status: '需求设计中', statusKey: 'design' },
  { title: '余额续费弹窗优化',   line: 'OkeyProxy',  source: '客服',  pri: 'P1', priKey: 'p1', status: '进入开发',   statusKey: 'dev' },
  { title: '管理后台导出工单',   line: 'ipglobal',   source: '运营',  pri: 'P1', priKey: 'p1', status: '已纳入',     statusKey: 'planned' },
  { title: '国内 IP 弱引导跳转', line: 'GloryCloud', source: '业务',  pri: 'P2', priKey: 'p2', status: '已上线',     statusKey: 'live' },
  { title: '一键导出竞品对比',   line: 'PM 工作台',  source: '内部',  pri: 'P3', priKey: 'p3', status: '暂时挂起',   statusKey: 'hold' },
]

// ── 迭代 ──
const iterItems = [
  '一套工作台同时管理多条产品线，前台 / 管理后台需求同步可见',
  '迭代以泳道呈现，按 规划中 → 设计中 → 排期中 → 开发中 → 测试中 → 已上线 线性推进',
  '迭代下挂载 PRD 与关联需求；迭代切到「已上线」时，文档 / 需求自动级联到终态',
  '工作台首页"进行中的迭代"面板汇总本周需要推进的事项',
]
const iterCols = [
  { name: '规划中 · v2.1.0', tone: 'planning', docs: [
    { title: '客服工单一键转需求', line: 'ipglobal', pri: 'P1', priKey: 'p1' },
  ]},
  { name: '设计中 · v2.0.3', tone: 'designing', docs: [
    { title: '动态/静态余额续费', line: 'OkeyProxy', pri: 'P0', priKey: 'p0' },
    { title: '套餐升档引导',     line: 'OkeyProxy', pri: 'P1', priKey: 'p1' },
  ]},
  { name: '排期中 · v2.0.25', tone: 'scheduling', docs: [
    { title: '账实相符专项一期', line: 'ipglobal', pri: 'P1', priKey: 'p1' },
  ]},
  { name: '开发中 · v2.0.2', tone: 'developing', docs: [
    { title: '动态不限量优化',     line: 'GloryCloud', pri: 'P0', priKey: 'p0' },
    { title: '国内 IP 弱引导跳转', line: 'GloryCloud', pri: 'P2', priKey: 'p2' },
  ]},
  { name: '测试中 · v2.0.1', tone: 'testing', docs: [
    { title: '后台功能优化', line: 'GloryCloud', pri: 'P1', priKey: 'p1' },
  ]},
]

// ── 原型预览 ──
const previewItems = [
  '上传本地 HTML 或粘贴 Axure 等云端链接，统一从 /prototype-preview.html?documentId=… 进入',
  'YAML 批注含 id / selector / label / entry / precondition / rules，预览台自动注入数字气泡',
  '升级版「AI 助手」可阅读原型、回答 PRD 问题、给出批注调整建议',
  '只读模式 ?readonly=1 一键生成公网分享链接，外部同事可看不可改',
]

// ── 状态联动 ──
const flowRules = [
  { title: '把需求加入文档', color: 'linear-gradient(135deg,#6366f1,#8b5cf6)',
    from: { text: '需求 · 已接受 / 规划中', tone: 'gray' },
    to:   { text: '已纳入需求版本规划',     tone: 'indigo' },
    hint: '阻止终态 / 挂起需求加入文档' },
  { title: '文档 草稿 → 已完成', color: 'linear-gradient(135deg,#8b5cf6,#a855f7)',
    from: { text: '关联需求 · 已接受 / 规划中 / 已纳入', tone: 'gray' },
    to:   { text: '需求设计中', tone: 'purple' },
    hint: '只有文档级联可推进到"需求设计中"' },
  { title: '迭代切到 开发中', color: 'linear-gradient(135deg,#f59e0b,#ef4444)',
    from: { text: '迭代下文档关联的需求', tone: 'gray' },
    to:   { text: '进入开发', tone: 'orange' },
    hint: '一次级联，全部跟随' },
  { title: '迭代切到 已上线', color: 'linear-gradient(135deg,#10b981,#22c55e)',
    from: { text: '已完成文档 → 已上线',  tone: 'green' },
    to:   { text: '关联需求 → 已上线',    tone: 'green' },
    hint: '所有关联文档已上线的需求自动收尾' },
]

// ── 知识库 ──
const kbItems = [
  '按产品线归档参考基线、需求背景、用户访谈与竞品截图',
  '新需求评审时一键引用历史素材，避免重复造轮子',
  '团队共享：主子账号共用 reference / 目录，租户内信息一致',
  '与 PRD 章节双向链接，文档中"参考来源"自动可追溯',
]
const kbCards = [
  { emoji: '📐', bg: '#eff6ff', title: 'OkeyProxy 结算页参考基线',         meta: '参考基线 · 5 条沉淀 · 更新于 2 天前' },
  { emoji: '🔍', bg: '#fff7ed', title: '竞品 A：动态住宅 IP 计费拆解',     meta: '竞品分析 · 含截图 12 张' },
  { emoji: '💬', bg: '#f5f3ff', title: '用户访谈：5 位海外开发者',         meta: '用户访谈 · 录音 + 摘要' },
  { emoji: '📊', bg: '#ecfdf5', title: '套餐定价对比表（OkeyProxy vs 竞品）', meta: '参考基线 · 表格 · 4 列' },
]

// ── MCP ──
const mcpCards = [
  { title: '安装 MCP Server', desc: '在工作台「MCP 配置」页生成密钥，复制到 Cursor / Claude 配置中。', cmd: '~/.cursor/mcp.json' },
  { title: '查询需求与 PRD',  desc: 'AI 编辑器内直接询问需求验收标准、PRD 章节内容，无需切换浏览器。', cmd: 'pm.list_requirements({status:"in_dev"})' },
  { title: '写回工作台',      desc: '在 AI 协作中产生的评审纪要、用户故事可以直接写回 PRD。',           cmd: 'pm.append_prd({docId, section, text})' },
]

// ── 子账号 & 团队权限 ──
const tenantHero = [
  '主账号自助管理：在「团队账号」页直接添加 / 启用 / 禁用 / 编辑权限，无需联系运营',
  '权限按 7 大模块、30+ 叶节点逐项授予；写权限自动带上对应的「查看」权限',
  '所有 API 请求都经过权限校验，前端按钮按权限自动隐藏，后端兜底返回 403',
  '专业版主账号删除时，账号下所有子账号、需求与文档同步删除',
]

// 团队成员列表 mockup 数据
const teamMembers = [
  { account: 'designer@team.io', name: '林晓雯',  initial: '林', avatarBg: 'linear-gradient(135deg,#2563eb,#0ea5e9)',
    tpl: '产品编辑', tplKey: 'editor', permCount: 22, status: '正常', statusKey: 'active' },
  { account: 'dev-lead@team.io', name: '陈志远',  initial: '陈', avatarBg: 'linear-gradient(135deg,#7c3aed,#db2777)',
    tpl: '只读协作者', tplKey: 'viewer', permCount: 14, status: '正常', statusKey: 'active' },
  { account: 'pm-junior@team.io', name: '周婷',   initial: '周', avatarBg: 'linear-gradient(135deg,#f59e0b,#ef4444)',
    tpl: '自定义', tplKey: 'custom', permCount: 18, status: '正常', statusKey: 'active' },
  { account: 'wx_oN9k…（微信 SSO）', name: '何磊', initial: '何', avatarBg: 'linear-gradient(135deg,#10b981,#0ea5e9)',
    tpl: '全功能', tplKey: 'full', permCount: 30, status: '正常', statusKey: 'active' },
  { account: 'intern@team.io', name: '赵明',      initial: '赵', avatarBg: 'linear-gradient(135deg,#6366f1,#8b5cf6)',
    tpl: '只读协作者', tplKey: 'viewer', permCount: 14, status: '禁用', statusKey: 'disabled' },
]

// 三大子能力
const teamSubCards = [
  {
    title: '细粒度权限矩阵',
    iconBg: '#eff6ff', iconColor: '#2563eb',
    icon: '<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>',
    desc: '7 大模块 / 30+ 叶节点，覆盖需求池、文档、原型、批注、评论、画板、知识库与企微通知。',
    points: [
      '3 套预设：只读协作者 / 产品编辑 / 全功能',
      '权限规整：开「编辑」自动补「查看」',
      '评论删除分 delete_self / delete_any',
    ],
  },
  {
    title: '邀请链接 + 微信 SSO',
    iconBg: '#ecfdf5', iconColor: '#059669',
    icon: '<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M10 14a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07L11.93 6"/><path d="M14 10a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07L12.07 18"/></svg>',
    desc: '主账号一键生成 24h 一次性邀请链接，被邀请人自助注册或微信扫码即可入团。',
    points: [
      '链接 24h 内有效，仅可使用 1 次',
      '微信 SSO 入团：同一 wxUid 在同一租户幂等',
      '注册时即按预设权限生效，无需二次配置',
    ],
  },
  {
    title: '数据 & 凭据边界',
    iconBg: '#fef3c7', iconColor: '#d97706',
    icon: '<svg width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    desc: 'MCP Key 管理只属于主账号；prd / reference 目录按主账号 short_id 隔离，子账号共享同一份。',
    points: [
      'MCP Key 不下放：子账号无法创建/查看密钥',
      '目录复用：子账号直接读写主账号 short_id/',
      '套餐降档前需先删除全部子账号',
    ],
  },
]

// 权限树预览（mockup）
const permTree = [
  { label: '需求文档', children: [
    { id: 'docs.document.view',   label: '查看' },
    { id: 'docs.document.create', label: '新建' },
    { id: 'docs.document.edit',   label: '编辑' },
    { id: 'docs.document.delete', label: '删除' },
  ]},
  { label: '原型预览台', children: [
    { id: 'prd.prototype.annotation.create',  label: '新建批注' },
    { id: 'prd.prototype.annotation.delete',  label: '删除批注' },
    { id: 'prd.prototype.comment.reply',      label: '回复评论' },
    { id: 'prd.prototype.comment.delete_any', label: '删除他人评论' },
    { id: 'prd.prototype.ai_assistant.chat', label: 'AI 助手对话（只读）' },
    { id: 'prd.prototype.ai_assistant.edit', label: 'AI 助手可改 PRD/原型' },
  ]},
  { label: '需求池 & 知识库', children: [
    { id: 'pool.item.edit',         label: '需求池编辑' },
    { id: 'knowledge.base.view',    label: '知识库查看' },
    { id: 'knowledge.file.create',  label: '上传文件' },
    { id: 'knowledge.file.delete',  label: '删除文件' },
  ]},
]

// 预设模板已授予集合（简化，用于 mockup 展示）
const VIEWER_GRANTED = ['docs.document.view', 'pool.item.view', 'knowledge.base.view', 'prd.prototype.annotation.view']
const EDITOR_GRANTED = [
  'docs.document.view', 'docs.document.create', 'docs.document.edit',
  'prd.prototype.annotation.create', 'prd.prototype.comment.reply',
  'prd.prototype.ai_assistant.chat', 'prd.prototype.ai_assistant.edit',
  'pool.item.edit', 'knowledge.base.view',
]
const FULL_GRANTED = [
  'docs.document.view', 'docs.document.create', 'docs.document.edit', 'docs.document.delete',
  'prd.prototype.annotation.create', 'prd.prototype.annotation.delete',
  'prd.prototype.comment.reply', 'prd.prototype.comment.delete_any',
  'prd.prototype.ai_assistant.chat', 'prd.prototype.ai_assistant.edit',
  'pool.item.edit', 'knowledge.base.view', 'knowledge.file.create', 'knowledge.file.delete',
]

const perm = reactive({ preset: 'editor' })
function currentGranted() {
  if (perm.preset === 'viewer') return VIEWER_GRANTED
  if (perm.preset === 'full') return FULL_GRANTED
  return EDITOR_GRANTED
}
function leafGranted(id: string) {
  return currentGranted().includes(id)
}
function nodeGrantedCount(node: { children: { id: string }[] }) {
  return node.children.filter(c => leafGranted(c.id)).length
}
function nodeState(node: { children: { id: string }[] }) {
  const cnt = nodeGrantedCount(node)
  if (cnt === 0) return 'off'
  if (cnt === node.children.length) return 'on'
  return 'half'
}

// 邀请流程 4 步
const inviteSteps = [
  { title: '主账号生成链接', desc: '在「团队账号」页选好预设权限或自定义后，点击「生成邀请链接」。' },
  { title: '发送给团队成员', desc: '复制链接通过邮件、IM 或飞书发出；链接含 24h 有效期签名。' },
  { title: '注册 / 微信 SSO', desc: '被邀请人打开链接，用邮箱+密码注册，或微信扫码 SSO 一键入团。' },
  { title: '自动归属本租户', desc: '注册成功后自动绑定到主账号，按预设权限生效，可直接访问工作台。' },
]

// 边界与联动
const tenantEdges = [
  'MCP Key 管理权限对子账号永久禁用（catalog.js · BLOCKED_FOR_SUB）',
  '主账号套餐降档前会校验：若仍有子账号则拒绝，提示「请先删除全部子账号后再调整套餐」',
  '子账号被禁用后立即失去 API 访问，已签发的 JWT 在下次请求被识别为禁用态',
  '同一微信号在同一租户下幂等：重复扫码不会重复创建子账号，只刷新 SSO 资料',
  '只读模式 ?readonly=1 对子账号同样生效：所有 PUT / POST / DELETE 返回 403',
]

// ── 分享部署 ──
const shareCards = [
  { tag: '本地', title: '同机直连', desc: 'npm start 启动 server，浏览器访问本机端口即可。', url: 'http://127.0.0.1:3765/' },
  { tag: '局域网', title: '同 Wi-Fi 共享', desc: '默认监听 0.0.0.0，团队同事用局域网 IP 即可访问。', url: 'http://192.168.x.x:3765/' },
  { tag: '公网只读', title: 'Cloudflare 隧道', desc: '隧道暴露 + ?readonly=1，外部同事可看不可改。', url: 'https://pm.你的域名/?readonly=1' },
]

// ── 时序 ──
const timeline = [
  { color: 'linear-gradient(135deg,#6366f1,#8b5cf6)', title: '业务侧提需求', desc: '客服 / 业务 / 研发把想法录入需求池，状态默认「已接受」。' },
  { color: 'linear-gradient(135deg,#8b5cf6,#a855f7)', title: 'PM 写 PRD',     desc: '从需求池挑卡片，新建文档，AI 助手补齐章节模板。' },
  { color: 'linear-gradient(135deg,#06b6d4,#0ea5e9)', title: '原型与评审',   desc: '上传 HTML / Axure 链接，预览台批注 + AI 反馈结合评审。' },
  { color: 'linear-gradient(135deg,#f59e0b,#ef4444)', title: '迭代推进',     desc: '迭代切到「开发中」，关联需求一键级联到「进入开发」。' },
  { color: 'linear-gradient(135deg,#10b981,#22c55e)', title: '上线复盘',     desc: '迭代切到「已上线」，文档与需求同步收尾，沉淀进知识库。' },
]

// ── reveal 动画 ──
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
.features-page { background: #fff; }

/* =============================================
   HERO
   ============================================= */
.fp-hero {
  position: relative;
  padding: 140px 0 80px;
  background: var(--gray-900);
  overflow: hidden;
}
.fp-hero-bg {
  position: absolute; inset: 0; z-index: 0;
  background:
    radial-gradient(ellipse 70% 50% at 25% 35%, rgba(37,99,235,.55) 0%, transparent 60%),
    radial-gradient(ellipse 55% 45% at 80% 25%, rgba(14,165,233,.4) 0%, transparent 55%),
    radial-gradient(ellipse 50% 40% at 50% 100%, rgba(16,185,129,.2) 0%, transparent 60%),
    var(--gray-900);
}
.fp-hero-grid {
  position: absolute; inset: 0; z-index: 1; opacity: .12;
  background-image: radial-gradient(circle, rgba(255,255,255,.8) 1px, transparent 1px);
  background-size: 40px 40px;
}
.fp-hero-orb { position: absolute; border-radius: 50%; filter: blur(60px); z-index: 1; }
.fp-hero-orb-1 { width: 460px; height: 460px; background: rgba(37,99,235,.25); top: -120px; left: -120px; }
.fp-hero-orb-2 { width: 360px; height: 360px; background: rgba(14,165,233,.2); top: 30px; right: -80px; }

.fp-hero-inner {
  position: relative; z-index: 10;
  max-width: 920px; margin: 0 auto;
  text-align: center; padding: 0 32px;
}
.fp-hero-badge {
  display: inline-flex; align-items: center; gap: 8px;
  background: rgba(255,255,255,.08); border: 1px solid rgba(255,255,255,.15);
  border-radius: 99px; padding: 7px 16px;
  font-size: 13px; color: rgba(255,255,255,.85);
  margin-bottom: 28px;
}
.fp-hero-badge-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--accent-400); }
.fp-hero-title {
  font-size: clamp(36px, 5.5vw, 60px);
  font-weight: 900; line-height: 1.08; letter-spacing: -.04em;
  color: #fff; margin-bottom: 20px;
}
.fp-hero-sub {
  font-size: clamp(16px, 1.5vw, 18.5px); line-height: 1.7;
  color: rgba(255,255,255,.65); max-width: 720px; margin: 0 auto 40px;
}
.fp-hero-sub strong { color: rgba(255,255,255,.95); font-weight: 600; }

/* 锚点 bar */
.fp-anchor-bar {
  display: flex; flex-wrap: wrap; justify-content: center; gap: 8px;
  max-width: 720px; margin: 0 auto;
}
.fp-anchor {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 8px 14px;
  background: rgba(255,255,255,.06);
  border: 1px solid rgba(255,255,255,.12);
  border-radius: 99px;
  font-size: 13px; color: rgba(255,255,255,.78);
  transition: all .2s;
}
.fp-anchor:hover { background: rgba(255,255,255,.14); border-color: rgba(255,255,255,.28); color: #fff; }
.fp-anchor-icon { display: inline-flex; opacity: .7; }

/* =============================================
   SECTION 通用
   ============================================= */
.fp-section { padding: 96px 0; }
.fp-section--alt { background: var(--gray-50); }
.fp-section--dark { position: relative; background: var(--gray-900); overflow: hidden; }
.fp-dark-bg {
  position: absolute; inset: 0;
  background:
    radial-gradient(ellipse 60% 50% at 30% 50%, rgba(2,132,199,.35) 0%, transparent 60%),
    radial-gradient(ellipse 50% 40% at 75% 70%, rgba(124,58,237,.3) 0%, transparent 55%),
    var(--gray-900);
}
.fp-dark-inner { position: relative; z-index: 2; }

/* =============================================
   矩阵 9 卡
   ============================================= */
.fp-matrix {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 18px;
}
.fp-matrix-card {
  display: flex; flex-direction: column;
  background: #fff;
  border: 1px solid var(--gray-200);
  border-radius: var(--radius-xl);
  padding: 22px 22px 20px;
  text-decoration: none; color: inherit;
  transition: all .2s ease;
}
.fp-matrix-card:hover {
  border-color: var(--primary-200);
  transform: translateY(-3px);
  box-shadow: 0 12px 32px rgba(37,99,235,.10);
}
.fp-matrix-card__icon {
  width: 46px; height: 46px; border-radius: 12px;
  display: flex; align-items: center; justify-content: center;
  margin-bottom: 14px;
}
.fp-matrix-card__title { font-size: 16px; font-weight: 700; color: var(--gray-900); margin-bottom: 6px; }
.fp-matrix-card__desc { font-size: 13px; line-height: 1.55; color: var(--gray-500); flex: 1; }
.fp-matrix-card__more {
  margin-top: 14px;
  font-size: 12.5px; font-weight: 600;
  color: var(--primary-600);
}
@media (max-width: 900px) { .fp-matrix { grid-template-columns: repeat(2, 1fr); } }
@media (max-width: 560px) { .fp-matrix { grid-template-columns: 1fr; } }

/* =============================================
   Detail 左右双栏
   ============================================= */
.fp-detail {
  display: grid;
  grid-template-columns: 1fr 1.05fr;
  gap: 64px;
  align-items: center;
}
.fp-detail--reverse { direction: rtl; }
.fp-detail--reverse > * { direction: ltr; }
.fp-detail__copy h2 { letter-spacing: -.02em; }
.fp-detail__copy .body-lg { color: var(--gray-600); }

.fp-bullets { list-style: none; padding: 0; margin: 20px 0 18px; }
.fp-bullets li {
  display: flex; align-items: flex-start; gap: 10px;
  font-size: 14.5px; line-height: 1.65; color: var(--gray-700);
  margin-bottom: 10px;
}
.fp-bullet-dot {
  width: 6px; height: 6px; border-radius: 50%;
  background: var(--primary-500);
  margin-top: 9px; flex-shrink: 0;
}

.fp-detail-tags { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.fp-tag {
  font-size: 12px; font-weight: 600;
  padding: 4px 10px; border-radius: 99px;
  background: var(--gray-100); color: var(--gray-600);
}
.fp-tag--ai {
  background: linear-gradient(90deg, rgba(124,58,237,.12), rgba(37,99,235,.12));
  color: #7c3aed;
}

/* =============================================
   Mockup 通用容器
   ============================================= */
.fp-mockup {
  background: #fff;
  border: 1px solid var(--gray-200);
  border-radius: var(--radius-xl);
  box-shadow: var(--shadow-lg);
  overflow: hidden;
}
.fp-mockup__head {
  display: flex; align-items: center; gap: 12px;
  background: var(--gray-100);
  border-bottom: 1px solid var(--gray-200);
  padding: 10px 16px;
}
.fp-mockup__dots { display: flex; gap: 6px; }
.fp-mockup__dots span { width: 10px; height: 10px; border-radius: 50%; }
.fp-mockup__path { font-size: 12px; color: var(--gray-500); font-family: 'JetBrains Mono', monospace; }
.fp-mockup__body { padding: 22px; min-height: 360px; }

/* PRD mockup */
.fp-mockup__body--prd { display: flex; flex-direction: column; gap: 8px; }
.fp-prd-meta { display: flex; gap: 8px; align-items: center; margin-bottom: 4px; }
.fp-prd-status { font-size: 11px; padding: 2px 8px; border-radius: 99px; font-weight: 600; }
.fp-prd-status--draft { background: #f1f5f9; color: var(--gray-600); }
.fp-prd-iter { font-size: 12px; color: var(--gray-500); }
.fp-prd-h1 { font-size: 18px; font-weight: 800; color: var(--gray-900); margin-bottom: 4px; }
.fp-prd-h2 { font-size: 12.5px; font-weight: 700; color: var(--primary-600); font-family: 'JetBrains Mono', monospace; margin-top: 6px; }
.fp-prd-row { font-size: 13.5px; color: var(--gray-700); }
.fp-prd-skeleton { height: 8px; border-radius: 4px; background: linear-gradient(90deg, var(--gray-100), var(--gray-200), var(--gray-100)); }
.fp-prd-table { display: flex; flex-direction: column; gap: 6px; }
.fp-prd-tr {
  display: flex; justify-content: space-between; align-items: center;
  padding: 8px 12px; border-radius: 8px;
  background: var(--gray-50); border: 1px solid var(--gray-200);
  font-size: 13px; color: var(--gray-700);
}
.fp-prd-tg { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 4px; background: #fee2e2; color: #dc2626; }
.fp-prd-tg--alt { background: #fef3c7; color: #d97706; }
.fp-prd-chip-row { display: flex; gap: 6px; flex-wrap: wrap; }
.fp-prd-chip {
  font-size: 12px; padding: 4px 10px; border-radius: 6px;
  background: var(--primary-50); color: var(--primary-700);
  border: 1px solid var(--primary-100);
}

/* 需求池 mockup */
.fp-mockup__body--pool { display: flex; flex-direction: column; gap: 12px; }
.fp-pool-filter { display: flex; flex-wrap: wrap; gap: 6px; }
.fp-pool-chip {
  font-size: 12px; padding: 4px 12px; border-radius: 99px;
  background: var(--gray-100); color: var(--gray-600);
  border: 1px solid transparent;
}
.fp-pool-chip.is-on { background: var(--primary-50); color: var(--primary-700); border-color: var(--primary-200); font-weight: 600; }
.fp-pool-list { display: flex; flex-direction: column; gap: 6px; }
.fp-pool-item {
  display: grid; grid-template-columns: 36px 1fr auto;
  gap: 12px; align-items: center;
  padding: 10px 14px; border-radius: 10px;
  background: var(--gray-50); border: 1px solid var(--gray-200);
}
.fp-pool-pri {
  display: inline-flex; align-items: center; justify-content: center;
  width: 30px; height: 22px; border-radius: 4px;
  font-size: 11px; font-weight: 800;
}
.fp-pool-pri--p0 { background: #fee2e2; color: #dc2626; }
.fp-pool-pri--p1 { background: #fef3c7; color: #d97706; }
.fp-pool-pri--p2 { background: #dbeafe; color: #2563eb; }
.fp-pool-pri--p3 { background: var(--gray-100); color: var(--gray-500); }
.fp-pool-title { font-size: 13.5px; font-weight: 600; color: var(--gray-800); margin-bottom: 2px; }
.fp-pool-meta { font-size: 11.5px; color: var(--gray-500); }
.fp-pool-status { font-size: 11.5px; font-weight: 600; padding: 3px 9px; border-radius: 99px; }
.fp-pool-status--design  { background: #f5f3ff; color: #7c3aed; }
.fp-pool-status--dev     { background: #fef3c7; color: #d97706; }
.fp-pool-status--planned { background: #dbeafe; color: #2563eb; }
.fp-pool-status--live    { background: #dcfce7; color: #16a34a; }
.fp-pool-status--hold    { background: var(--gray-100); color: var(--gray-500); }

/* 迭代 mockup */
.fp-mockup__body--iter {
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px;
  min-height: 320px;
}
.fp-iter-col {
  background: var(--gray-50);
  border-radius: 10px;
  border-top: 3px solid var(--gray-300);
  padding: 12px 10px;
  display: flex; flex-direction: column; gap: 8px;
}
.fp-iter-col--planning  { border-top-color: #94a3b8; }
.fp-iter-col--designing { border-top-color: #8b5cf6; }
.fp-iter-col--scheduling { border-top-color: #0ea5e9; }
.fp-iter-col--developing { border-top-color: #f59e0b; }
.fp-iter-col--testing   { border-top-color: #14b8a6; }
.fp-iter-col__head { display: flex; justify-content: space-between; align-items: center; }
.fp-iter-col__name { font-size: 12px; font-weight: 700; color: var(--gray-700); }
.fp-iter-col__count {
  font-size: 11px; font-weight: 700;
  padding: 1px 7px; border-radius: 99px;
  background: var(--gray-200); color: var(--gray-600);
}
.fp-iter-card {
  background: #fff; border: 1px solid var(--gray-200);
  border-radius: 8px; padding: 8px 10px;
}
.fp-iter-card__title { font-size: 12.5px; font-weight: 600; color: var(--gray-800); margin-bottom: 4px; }
.fp-iter-card__meta { display: flex; justify-content: space-between; align-items: center; }
.fp-iter-card__line { font-size: 11px; color: var(--gray-500); }
.fp-iter-card__pri { font-size: 10px; font-weight: 800; padding: 1px 6px; border-radius: 3px; }
.fp-iter-card__pri--p0 { background: #fee2e2; color: #dc2626; }
.fp-iter-card__pri--p1 { background: #fef3c7; color: #d97706; }
.fp-iter-card__pri--p2 { background: #dbeafe; color: #2563eb; }

/* 原型预览 mockup */
.fp-mockup__body--preview {
  display: grid; grid-template-columns: 1.4fr 1fr; gap: 14px;
  min-height: 360px;
}
.fp-prev-canvas { background: #0f1724; border-radius: 10px; padding: 16px; display: flex; align-items: center; justify-content: center; position: relative; }
.fp-prev-frame { position: relative; width: 100%; background: #f8fafc; border-radius: 8px; padding: 22px 18px; box-shadow: 0 6px 20px rgba(0,0,0,.25); }
.fp-prev-frame__bar { height: 12px; width: 60%; background: var(--gray-200); border-radius: 4px; margin-bottom: 14px; }
.fp-prev-frame__row { height: 60px; background: var(--gray-100); border-radius: 6px; margin-bottom: 12px; border: 1px dashed var(--gray-300); }
.fp-prev-frame__btn { height: 30px; width: 110px; background: var(--primary-500); border-radius: 6px; }
.fp-prev-bubble {
  position: absolute;
  width: 22px; height: 22px;
  border-radius: 50%;
  background: linear-gradient(135deg, #f59e0b, #ef4444);
  color: #fff; font-size: 12px; font-weight: 800;
  display: inline-flex; align-items: center; justify-content: center;
  box-shadow: 0 4px 10px rgba(239,68,68,.4);
  border: 2px solid #fff;
}
.fp-prev-bubble--1 { top: 12px; right: 28%; }
.fp-prev-bubble--2 { top: 70px; right: 18px; }
.fp-prev-bubble--3 { bottom: 18px; left: 36px; }

.fp-prev-ai {
  background: linear-gradient(180deg, #1a2235, #0f1724);
  border-radius: 10px; padding: 16px;
  color: #fff;
  display: flex; flex-direction: column; gap: 12px;
}
.fp-prev-ai__head { display: flex; align-items: center; gap: 8px; font-size: 12.5px; font-weight: 700; color: rgba(255,255,255,.85); }
.fp-prev-ai__dot { width: 8px; height: 8px; border-radius: 50%; background: var(--accent-400); }
.fp-prev-ai__msg {
  background: rgba(255,255,255,.06); border: 1px solid rgba(255,255,255,.1);
  border-radius: 8px; padding: 12px;
  font-size: 13px; line-height: 1.65; color: rgba(255,255,255,.82);
}
.fp-prev-ai__msg em { font-style: normal; color: var(--accent-400); font-weight: 600; }
.fp-prev-ai__actions { display: flex; gap: 6px; }
.fp-prev-ai__btn {
  flex: 1; text-align: center;
  font-size: 12px; font-weight: 600;
  padding: 8px 10px; border-radius: 6px;
  background: rgba(255,255,255,.08); color: rgba(255,255,255,.7);
}
.fp-prev-ai__btn--primary { background: var(--primary-600); color: #fff; }

@media (max-width: 900px) {
  .fp-detail { grid-template-columns: 1fr; gap: 32px; }
  .fp-detail--reverse { direction: ltr; }
  .fp-mockup__body--preview { grid-template-columns: 1fr; }
}

/* =============================================
   状态联动 — 规则卡
   ============================================= */
.fp-flow-rules {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 16px;
}
.fp-flow-rule {
  background: #fff; border: 1px solid var(--gray-200);
  border-radius: var(--radius-xl);
  padding: 20px 22px;
}
.fp-flow-rule__num {
  display: inline-flex; align-items: center; justify-content: center;
  width: 32px; height: 32px; border-radius: 9px;
  color: #fff; font-size: 14px; font-weight: 800;
  margin-bottom: 12px;
}
.fp-flow-rule__title { font-size: 15px; font-weight: 700; color: var(--gray-900); margin-bottom: 12px; }
.fp-flow-rule__chain { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; }
.fp-flow-chip {
  font-size: 12px; font-weight: 600;
  padding: 5px 10px; border-radius: 6px;
}
.fp-flow-chip[data-tone="gray"]   { background: var(--gray-100); color: var(--gray-700); }
.fp-flow-chip[data-tone="indigo"] { background: #e0e7ff; color: #4338ca; }
.fp-flow-chip[data-tone="purple"] { background: #f5f3ff; color: #7c3aed; }
.fp-flow-chip[data-tone="orange"] { background: #fef3c7; color: #d97706; }
.fp-flow-chip[data-tone="green"]  { background: #dcfce7; color: #16a34a; }
.fp-flow-arrow { color: var(--gray-400); font-size: 14px; }
.fp-flow-rule__hint { font-size: 12.5px; color: var(--gray-500); line-height: 1.55; }

.fp-flow-footnote {
  margin-top: 32px;
  background: var(--primary-50);
  border: 1px solid var(--primary-100);
  border-radius: var(--radius-lg);
  padding: 14px 18px;
  font-size: 13.5px; line-height: 1.65;
  color: var(--gray-700);
  text-align: center;
}
@media (max-width: 768px) { .fp-flow-rules { grid-template-columns: 1fr; } }

/* =============================================
   知识库 mockup
   ============================================= */
.fp-mockup__body--kb {
  display: grid; grid-template-columns: 180px 1fr; gap: 16px;
  min-height: 320px;
}
.fp-kb-side { background: var(--gray-50); border-radius: 10px; padding: 12px; }
.fp-kb-side__title { font-size: 11px; font-weight: 700; color: var(--gray-500); text-transform: uppercase; letter-spacing: .06em; margin-bottom: 6px; }
.fp-kb-side__item {
  padding: 7px 10px; border-radius: 6px;
  font-size: 12.5px; color: var(--gray-600);
  margin-bottom: 2px;
}
.fp-kb-side__item.is-on { background: #fff; color: var(--primary-700); font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,.05); }
.fp-kb-main { display: flex; flex-direction: column; gap: 10px; }
.fp-kb-card {
  display: flex; gap: 12px; align-items: center;
  padding: 12px 14px; border-radius: 10px;
  background: #fff; border: 1px solid var(--gray-200);
}
.fp-kb-card__icon {
  width: 36px; height: 36px; border-radius: 9px;
  display: flex; align-items: center; justify-content: center;
  font-size: 18px;
}
.fp-kb-card__title { font-size: 13.5px; font-weight: 700; color: var(--gray-800); margin-bottom: 3px; }
.fp-kb-card__meta  { font-size: 11.5px; color: var(--gray-500); }
@media (max-width: 600px) { .fp-mockup__body--kb { grid-template-columns: 1fr; } }

/* =============================================
   MCP（深色）
   ============================================= */
.fp-mcp-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 18px;
}
.fp-mcp-card {
  background: rgba(255,255,255,.04);
  border: 1px solid rgba(255,255,255,.1);
  border-radius: var(--radius-xl);
  padding: 24px;
  transition: all .2s;
}
.fp-mcp-card:hover { background: rgba(255,255,255,.07); border-color: rgba(255,255,255,.2); transform: translateY(-3px); }
.fp-mcp-card__num {
  font-size: 12px; font-weight: 800;
  color: var(--accent-400);
  letter-spacing: .12em;
  margin-bottom: 10px;
}
.fp-mcp-card__title { font-size: 17px; font-weight: 700; color: #fff; margin-bottom: 8px; }
.fp-mcp-card__desc { font-size: 13.5px; line-height: 1.65; color: rgba(255,255,255,.6); margin-bottom: 14px; }
.fp-mcp-card__code {
  display: block;
  background: rgba(0,0,0,.4);
  border: 1px solid rgba(255,255,255,.08);
  border-radius: 8px;
  padding: 10px 12px;
  font-family: 'JetBrains Mono', monospace;
  font-size: 12px; color: var(--accent-400);
  word-break: break-all;
}
@media (max-width: 900px) { .fp-mcp-grid { grid-template-columns: 1fr; } }

/* =============================================
   团队 mockup —— 成员列表
   ============================================= */
.fp-mockup__body--team {
  display: flex; flex-direction: column; gap: 10px;
  min-height: 360px;
}
.fp-team-bar {
  display: flex; align-items: center; gap: 12px;
  padding: 10px 12px;
  background: var(--gray-50);
  border-radius: 8px;
}
.fp-team-bar__title { font-size: 14px; font-weight: 700; color: var(--gray-800); flex: 1; }
.fp-team-bar__count {
  font-size: 12px; font-weight: 600;
  padding: 3px 10px; border-radius: 99px;
  background: var(--primary-50); color: var(--primary-700);
}
.fp-team-bar__btn {
  font-size: 12px; font-weight: 600;
  padding: 6px 12px; border-radius: 6px;
  background: var(--primary-600); color: #fff;
}
.fp-team-row {
  display: grid;
  grid-template-columns: 1.7fr 1.4fr 0.9fr 1fr;
  gap: 12px;
  align-items: center;
  padding: 10px 12px;
  border: 1px solid var(--gray-200);
  border-radius: 8px;
  background: #fff;
}
.fp-team-row--head {
  background: transparent;
  border: 0;
  padding: 4px 12px;
  font-size: 11px; font-weight: 700;
  color: var(--gray-400);
  text-transform: uppercase;
  letter-spacing: .06em;
}
.fp-team-account { display: flex; align-items: center; gap: 10px; min-width: 0; }
.fp-team-avatar {
  width: 32px; height: 32px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  color: #fff; font-size: 13px; font-weight: 700;
  flex-shrink: 0;
}
.fp-team-name { font-size: 12.5px; font-weight: 600; color: var(--gray-800); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 140px; }
.fp-team-meta { font-size: 11px; color: var(--gray-500); }
.fp-team-perm { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.fp-team-perm__tag {
  font-size: 11px; font-weight: 600;
  padding: 2px 8px; border-radius: 4px;
}
.fp-team-perm__tag--viewer  { background: var(--gray-100); color: var(--gray-700); }
.fp-team-perm__tag--editor  { background: #dbeafe; color: #2563eb; }
.fp-team-perm__tag--full    { background: #dcfce7; color: #16a34a; }
.fp-team-perm__tag--custom  { background: #f5f3ff; color: #7c3aed; }
.fp-team-perm__count { font-size: 10.5px; color: var(--gray-500); }
.fp-team-status {
  display: inline-flex; align-items: center; gap: 5px;
  font-size: 11.5px; font-weight: 600;
}
.fp-team-status__dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.fp-team-status--active   { color: #16a34a; }
.fp-team-status--disabled { color: var(--gray-400); }
.fp-team-actions { display: flex; gap: 10px; }
.fp-team-link { font-size: 11.5px; font-weight: 600; color: var(--primary-600); cursor: pointer; }
.fp-team-link--warn { color: #d97706; }

/* =============================================
   三大子能力卡
   ============================================= */
.fp-team-subs {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 18px;
  margin: 48px 0 24px;
}
.fp-team-sub {
  background: #fff;
  border: 1px solid var(--gray-200);
  border-radius: var(--radius-xl);
  padding: 22px;
  transition: all .2s;
}
.fp-team-sub:hover {
  border-color: var(--primary-200);
  box-shadow: 0 8px 24px rgba(37,99,235,.06);
  transform: translateY(-2px);
}
.fp-team-sub__head { display: flex; align-items: center; gap: 10px; margin-bottom: 12px; }
.fp-team-sub__icon {
  width: 38px; height: 38px; border-radius: 10px;
  display: inline-flex; align-items: center; justify-content: center;
}
.fp-team-sub__title { font-size: 16px; font-weight: 700; color: var(--gray-900); }
.fp-team-sub__desc { font-size: 13.5px; line-height: 1.6; color: var(--gray-600); margin-bottom: 12px; }
.fp-team-sub__list { list-style: none; padding: 0; margin: 0; }
.fp-team-sub__list li {
  position: relative;
  padding-left: 16px;
  font-size: 12.5px; line-height: 1.6;
  color: var(--gray-600);
  margin-bottom: 4px;
}
.fp-team-sub__list li::before {
  content: ''; position: absolute; left: 0; top: 9px;
  width: 5px; height: 5px; border-radius: 50%;
  background: var(--primary-400);
}
@media (max-width: 900px) { .fp-team-subs { grid-template-columns: 1fr; } }

/* =============================================
   权限树 + 邀请流程 双栏
   ============================================= */
.fp-team-grid {
  display: grid;
  grid-template-columns: 1.05fr 1fr;
  gap: 20px;
  margin-bottom: 28px;
}
@media (max-width: 900px) { .fp-team-grid { grid-template-columns: 1fr; } }

/* —— 权限树卡 —— */
.fp-perm-card {
  background: #fff;
  border: 1px solid var(--gray-200);
  border-radius: var(--radius-xl);
  padding: 22px;
}
.fp-perm-card__head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; }
.fp-perm-card__title { font-size: 15px; font-weight: 700; color: var(--gray-900); }
.fp-perm-card__count { font-size: 12px; color: var(--gray-500); }
.fp-perm-presets { display: flex; gap: 6px; margin-bottom: 14px; }
.fp-perm-preset {
  flex: 1; text-align: center;
  font-size: 12.5px; font-weight: 600;
  padding: 7px 10px; border-radius: 8px;
  background: var(--gray-50);
  border: 1px solid var(--gray-200);
  color: var(--gray-600);
  cursor: pointer;
  transition: all .15s;
}
.fp-perm-preset:hover { border-color: var(--primary-200); color: var(--primary-700); }
.fp-perm-preset.is-on {
  background: var(--primary-600);
  border-color: var(--primary-600);
  color: #fff;
  box-shadow: 0 4px 10px rgba(37,99,235,.25);
}
.fp-perm-tree { display: flex; flex-direction: column; gap: 10px; }
.fp-perm-node {
  background: var(--gray-50);
  border: 1px solid var(--gray-200);
  border-radius: 8px;
  padding: 10px 12px;
}
.fp-perm-node__head { display: flex; align-items: center; gap: 8px; }
.fp-perm-node__label { font-size: 13px; font-weight: 700; color: var(--gray-800); flex: 1; }
.fp-perm-node__count {
  font-size: 11px; font-weight: 600;
  padding: 2px 8px; border-radius: 99px;
  background: #fff; border: 1px solid var(--gray-200);
  color: var(--gray-500);
}
.fp-perm-node__count--block {
  background: #fef2f2;
  border-color: #fecaca;
  color: #dc2626;
}
.fp-perm-children {
  display: flex; flex-wrap: wrap; gap: 6px 14px;
  margin-top: 8px;
  padding-left: 22px;
}
.fp-perm-leaf {
  display: inline-flex; align-items: center; gap: 6px;
  font-size: 12px; color: var(--gray-600);
}
.fp-perm-check {
  width: 14px; height: 14px; border-radius: 4px;
  background: #fff; border: 1.5px solid var(--gray-300);
  display: inline-flex; align-items: center; justify-content: center;
  position: relative;
  flex-shrink: 0;
}
.fp-perm-check--sm { width: 12px; height: 12px; border-radius: 3px; }
.fp-perm-check--on {
  background: var(--primary-600);
  border-color: var(--primary-600);
}
.fp-perm-check--on::after {
  content: ''; width: 6px; height: 3px;
  border-left: 2px solid #fff; border-bottom: 2px solid #fff;
  transform: rotate(-45deg) translate(1px, -1px);
}
.fp-perm-check--sm.fp-perm-check--on::after { width: 5px; height: 2.5px; transform: rotate(-45deg) translate(1px, -1px); }
.fp-perm-check--half {
  background: var(--primary-600);
  border-color: var(--primary-600);
}
.fp-perm-check--half::after {
  content: ''; width: 7px; height: 2px;
  background: #fff;
}
.fp-perm-check--off { background: #fff; }
.fp-perm-check--lock {
  background: #fef2f2;
  border-color: #fecaca;
}
.fp-perm-check--lock::after {
  content: ''; width: 7px; height: 5px;
  border: 1.5px solid #dc2626; border-top: 0; border-radius: 0 0 2px 2px;
}
.fp-perm-node--blocked { background: #fef2f2; border-color: #fecaca; }
.fp-perm-node--blocked .fp-perm-node__label { color: #b91c1c; }

/* —— 邀请流程卡 —— */
.fp-invite-card {
  background: linear-gradient(180deg, #0f1724 0%, #1a2235 100%);
  border-radius: var(--radius-xl);
  padding: 22px;
  color: #fff;
  display: flex; flex-direction: column;
}
.fp-invite-card__head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; }
.fp-invite-card__title { font-size: 15px; font-weight: 700; color: #fff; }
.fp-invite-card__hint {
  font-size: 11px; font-weight: 600;
  padding: 2px 9px; border-radius: 99px;
  background: rgba(245,158,11,.18); color: #fcd34d;
}
.fp-invite-steps { display: flex; flex-direction: column; gap: 12px; flex: 1; }
.fp-invite-step {
  display: flex; gap: 12px; align-items: flex-start;
  padding: 10px 12px;
  background: rgba(255,255,255,.04);
  border: 1px solid rgba(255,255,255,.08);
  border-radius: 8px;
}
.fp-invite-step__num {
  width: 24px; height: 24px; border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, var(--accent-500), #0ea5e9);
  color: #fff; font-size: 12px; font-weight: 800;
  flex-shrink: 0;
}
.fp-invite-step__title { font-size: 13px; font-weight: 700; color: #fff; margin-bottom: 3px; }
.fp-invite-step__desc { font-size: 12px; line-height: 1.55; color: rgba(255,255,255,.58); }
.fp-invite-link {
  margin-top: 16px;
  display: flex; align-items: center; gap: 8px;
  background: rgba(0,0,0,.35);
  border: 1px solid rgba(255,255,255,.08);
  border-radius: 8px;
  padding: 8px 10px 8px 12px;
}
.fp-invite-link code {
  flex: 1;
  font-size: 11.5px;
  color: var(--accent-400);
  background: transparent;
  padding: 0;
  word-break: break-all;
}
.fp-invite-link__btn {
  font-size: 11.5px; font-weight: 600;
  padding: 6px 10px; border-radius: 6px;
  background: var(--primary-600); color: #fff;
  white-space: nowrap;
  cursor: pointer;
}

/* —— 边界提示 —— */
.fp-team-edge {
  margin-top: 8px;
  background: #fff;
  border: 1px solid var(--gray-200);
  border-radius: var(--radius-lg);
  padding: 18px 22px;
}
.fp-team-edge__title {
  display: flex; align-items: center; gap: 8px;
  font-size: 14px; font-weight: 700;
  color: var(--gray-800);
  margin-bottom: 10px;
}
.fp-team-edge__title svg { color: var(--primary-600); }
.fp-team-edge__list { display: flex; flex-direction: column; gap: 6px; }
.fp-team-edge__item {
  position: relative;
  padding: 4px 0 4px 16px;
  font-size: 13px; line-height: 1.65;
  color: var(--gray-600);
}
.fp-team-edge__item::before {
  content: ''; position: absolute; left: 4px; top: 13px;
  width: 4px; height: 4px; border-radius: 50%;
  background: var(--gray-400);
}

/* —— 团队 mockup 在小屏自适应 —— */
@media (max-width: 720px) {
  .fp-team-row {
    grid-template-columns: 1fr 1fr;
    gap: 8px;
  }
  .fp-team-row--head { display: none; }
  .fp-team-actions { justify-content: flex-end; }
}

/* =============================================
   分享 / 部署
   ============================================= */
.fp-share-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 16px;
}
.fp-share-card {
  background: #fff; border: 1px solid var(--gray-200);
  border-radius: var(--radius-xl);
  padding: 22px;
}
.fp-share-card__tag {
  display: inline-block;
  font-size: 11px; font-weight: 800; letter-spacing: .08em;
  text-transform: uppercase;
  padding: 3px 10px; border-radius: 99px;
  background: var(--primary-50); color: var(--primary-700);
  margin-bottom: 14px;
}
.fp-share-card__title { font-size: 16px; font-weight: 700; color: var(--gray-900); margin-bottom: 6px; }
.fp-share-card__desc  { font-size: 13.5px; line-height: 1.6; color: var(--gray-500); margin-bottom: 14px; min-height: 44px; }
.fp-share-card__url {
  background: var(--gray-900); border-radius: 8px;
  padding: 10px 12px;
}
.fp-share-card__url code {
  background: transparent;
  color: var(--accent-400);
  font-size: 12px;
  padding: 0;
  word-break: break-all;
}
@media (max-width: 900px) { .fp-share-grid { grid-template-columns: 1fr; } }

/* =============================================
   工作流时序
   ============================================= */
.fp-timeline {
  position: relative;
  max-width: 760px;
  margin: 0 auto;
  padding-left: 32px;
}
.fp-timeline__bar {
  position: absolute;
  left: 15px; top: 8px; bottom: 8px;
  width: 2px;
  background: linear-gradient(180deg, #6366f1, #8b5cf6, #06b6d4, #f59e0b, #10b981);
  border-radius: 1px;
}
.fp-timeline-step {
  position: relative;
  display: flex; gap: 16px; align-items: flex-start;
  padding-left: 0;
  margin-bottom: 18px;
}
.fp-timeline-step__dot {
  position: absolute; left: -32px; top: 2px;
  width: 32px; height: 32px;
  border-radius: 50%;
  display: inline-flex; align-items: center; justify-content: center;
  color: #fff; font-size: 13px; font-weight: 800;
  border: 3px solid #fff;
  box-shadow: 0 0 0 1px var(--gray-200);
}
.fp-timeline-step__card {
  flex: 1;
  background: #fff;
  border: 1px solid var(--gray-200);
  border-radius: var(--radius-lg);
  padding: 14px 18px;
}
.fp-timeline-step__title { font-size: 15px; font-weight: 700; color: var(--gray-900); margin-bottom: 4px; }
.fp-timeline-step__desc  { font-size: 13.5px; line-height: 1.6; color: var(--gray-600); }

/* =============================================
   CTA
   ============================================= */
.fp-cta-section { padding: 64px 0 96px; }
.fp-cta {
  position: relative; overflow: hidden;
  border-radius: var(--radius-2xl);
  padding: 64px 32px;
  text-align: center;
}
.fp-cta__bg {
  position: absolute; inset: 0;
  background: linear-gradient(135deg, var(--primary-700) 0%, var(--primary-900) 60%, #0f172a 100%);
  z-index: 0;
}
.fp-cta__content { position: relative; z-index: 2; color: #fff; }
.fp-cta__title { font-size: clamp(26px, 3.2vw, 38px); font-weight: 800; line-height: 1.2; margin-bottom: 14px; }
.fp-cta__sub { font-size: 16px; color: rgba(255,255,255,.7); margin-bottom: 28px; }
.fp-cta__actions { display: flex; justify-content: center; gap: 12px; flex-wrap: wrap; }

/* =============================================
   响应式
   ============================================= */
@media (max-width: 768px) {
  .fp-section { padding: 64px 0; }
  .fp-hero { padding: 110px 0 60px; }
}
</style>
