<template>
  <el-config-provider :locale="zhCn">
    <!-- 无外壳页面（登录回调等） -->
    <router-view v-if="$route.meta.hideShell" />

    <!-- 工作台布局 -->
    <div v-else class="app-layout">
      <header class="app-header">
        <router-link to="/dashboard" class="app-brand">
          <span class="app-brand__icon">PM</span>
          <span class="app-brand__text">PM 工作台</span>
        </router-link>

        <div class="app-header__right" v-if="auth.isLoggedIn">
          <el-dropdown trigger="click" placement="bottom-end" @command="handleCommand">
            <span class="user-trigger">
              <el-avatar :size="32" class="user-avatar">{{ avatarText }}</el-avatar>
              <span class="user-meta">
                <span class="user-name">{{ auth.displayName }}</span>
                <span class="user-role">
                  <el-tag size="small" class="plan-tag" :type="planTagType">
                    {{ auth.planLabel }}
                  </el-tag>
                  <span v-if="auth.roleHint" class="user-role-text">{{ auth.roleHint }}</span>
                </span>
              </span>
              <el-icon class="user-arrow"><ArrowDown /></el-icon>
            </span>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item disabled>
                  <el-icon><User /></el-icon> {{ auth.user?.account }}
                </el-dropdown-item>
                <el-dropdown-item v-if="auth.canManageTeam" command="team">
                  <el-icon><UserFilled /></el-icon> 团队账号
                </el-dropdown-item>
                <el-dropdown-item v-if="showUpgradeEntry" command="upgrade">
                  <el-icon><MagicStick /></el-icon> 申请升级版
                </el-dropdown-item>
                <el-dropdown-item v-if="auth.can('mcp.integration.view')" command="mcp">
                  <el-icon><Key /></el-icon> MCP 集成
                </el-dropdown-item>
                <el-dropdown-item
                  v-if="auth.canUseAiAssistant && auth.canAny('prd.prototype.ai_assistant.chat', 'prd.prototype.ai_assistant.edit')"
                  command="ai-settings"
                >
                  <el-icon><Cpu /></el-icon> AI API 设置
                </el-dropdown-item>
                <el-dropdown-item v-if="auth.can('settings.wechat.view')" command="notifications">
                  <el-icon><Bell /></el-icon> 企微通知设置
                </el-dropdown-item>
                <el-dropdown-item command="sso">
                  <el-icon><Link /></el-icon> 企业 SSO 绑定
                  <el-tag
                    v-if="auth.ssoBound"
                    size="small"
                    type="success"
                    style="margin-left: 6px;"
                  >
                    已绑定
                  </el-tag>
                </el-dropdown-item>
                <el-dropdown-item divided command="website">
                  <el-icon><HomeFilled /></el-icon> 返回官网
                </el-dropdown-item>
                <el-dropdown-item command="logout">
                  <el-icon><SwitchButton /></el-icon> 退出登录
                </el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>

      <div class="app-body">
        <aside class="app-sidebar">
          <nav class="app-nav">
            <router-link
              v-if="auth.can('dashboard.home.view')"
              to="/dashboard"
              class="app-nav__link"
              active-class="is-active"
            >
              <el-icon class="app-nav__icon"><Menu /></el-icon>
              <span>工作台</span>
            </router-link>
            <router-link
              v-if="auth.can('docs.document.view')"
              to="/docs"
              class="app-nav__link"
              active-class="is-active"
              :class="{ 'is-active': $route.path.startsWith('/docs') }"
            >
              <el-icon class="app-nav__icon"><Document /></el-icon>
              <span>需求文档</span>
            </router-link>
            <router-link
              v-if="auth.can('docs.product_line.view')"
              to="/product-lines"
              class="app-nav__link"
              active-class="is-active"
              :class="{ 'is-active': $route.path.startsWith('/product-lines') }"
            >
              <el-icon class="app-nav__icon"><Grid /></el-icon>
              <span>产品线</span>
            </router-link>
            <router-link
              v-if="auth.can('docs.iteration.view')"
              to="/iterations"
              class="app-nav__link"
              active-class="is-active"
              :class="{ 'is-active': $route.path.startsWith('/iterations') }"
            >
              <el-icon class="app-nav__icon"><Calendar /></el-icon>
              <span>迭代管理</span>
            </router-link>
            <router-link
              v-if="auth.can('pool.item.view')"
              to="/pool"
              class="app-nav__link"
              active-class="is-active"
              :class="{ 'is-active': $route.path === '/pool' }"
            >
              <el-icon class="app-nav__icon"><List /></el-icon>
              <span>需求池</span>
            </router-link>
            <router-link
              v-if="auth.can('knowledge.base.view')"
              to="/knowledge"
              class="app-nav__link"
              active-class="is-active"
              :class="{ 'is-active': $route.path.startsWith('/knowledge') }"
            >
              <el-icon class="app-nav__icon"><Collection /></el-icon>
              <span>知识库</span>
            </router-link>
          </nav>
        </aside>

        <div class="app-content">
          <main class="app-main">
            <router-view />
          </main>
          <footer class="app-footer">
            <span>产品经理工作台 · 数据存储于 MySQL</span>
          </footer>
        </div>
      </div>
    </div>
  </el-config-provider>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import zhCn from 'element-plus/dist/locale/zh-cn.mjs'
import { useAuthStore } from '@/stores/auth'
import { devWebsiteUrl } from '@/utils/devOrigin'

const auth = useAuthStore()
const router = useRouter()

const avatarText = computed(() => {
  const name = auth.displayName
  return name ? name.charAt(0).toUpperCase() : 'U'
})

const planTagType = computed(() => {
  if (auth.isPro) return 'warning'
  if (auth.isPlus) return 'success'
  return 'info'
})

const showUpgradeEntry = computed(() => auth.isOwner && !auth.isPlus && !auth.isPro)

function handleCommand(cmd) {
  if (cmd === 'team') {
    router.push('/team')
  } else if (cmd === 'mcp') {
    router.push('/mcp')
  } else if (cmd === 'ai-settings') {
    router.push('/ai-settings')
  } else if (cmd === 'notifications') {
    router.push('/notifications')
  } else if (cmd === 'sso') {
    router.push('/sso-binding')
  } else if (cmd === 'upgrade') {
    router.push('/upgrade')
  } else if (cmd === 'logout') {
    auth.logout()
  } else if (cmd === 'website') {
    window.location.href = devWebsiteUrl()
  }
}
</script>

<style lang="scss" scoped>
.app-layout {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--app-bg);
}

.app-header {
  position: sticky;
  top: 0;
  z-index: 100;
  height: var(--header-h);
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0 24px 0 18px;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
}

.app-body {
  flex: 1;
  display: flex;
  min-height: 0;
}

.app-sidebar {
  position: sticky;
  top: var(--header-h);
  align-self: flex-start;
  height: calc(100vh - var(--header-h));
  width: var(--sidebar-w);
  flex-shrink: 0;
  background: var(--surface);
  border-right: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  padding: 16px 12px;
}

/* Brand block sits in the header */
.app-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  color: var(--text);
  font-weight: 600;
  font-size: 14px;
  letter-spacing: -0.1px;
  padding-right: 8px;
}

.app-brand__icon {
  width: 28px;
  height: 28px;
  border-radius: var(--radius-sm);
  background: var(--text);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  color: #fff;
  letter-spacing: 0.2px;
}

.app-brand__text { color: var(--text); }

/* Nav */
.app-nav {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
}

.app-nav__link {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 10px;
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text-secondary);
  border-radius: var(--radius-sm);
  transition: background-color var(--t-fast), color var(--t-fast);
  text-decoration: none;
  position: relative;

  &:hover {
    color: var(--text);
    background: var(--surface-hover);
  }

  &.is-active {
    color: var(--text);
    background: var(--surface-hover);
    font-weight: 600;
  }
  &.is-active::before {
    content: '';
    position: absolute;
    left: -12px;
    top: 6px;
    bottom: 6px;
    width: 2px;
    background: var(--brand);
    border-radius: 2px;
  }
}

.app-nav__icon {
  font-size: 16px;
  flex-shrink: 0;
  color: var(--text-tertiary);
}
.app-nav__link.is-active .app-nav__icon,
.app-nav__link:hover .app-nav__icon { color: var(--text-secondary); }

/* Header right area */
.app-header__right {
  display: flex;
  align-items: center;
  gap: 10px;
}

.plan-tag {
  border: none !important;
  font-weight: 600;
  letter-spacing: 0.2px;
}

.user-trigger {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  color: var(--text);
  padding: 6px 8px;
  border-radius: var(--radius-sm);
  transition: background-color var(--t-fast);

  &:hover { background: var(--surface-hover); }
}

.user-avatar {
  background: var(--brand) !important;
  color: #fff !important;
  font-size: 12.5px;
  font-weight: 600;
  flex-shrink: 0;
}

.user-meta {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  min-width: 0;
  gap: 1px;
}

.user-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--text);
  max-width: 160px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-role {
  font-size: 11px;
  color: var(--text-tertiary);
  display: flex;
  align-items: center;
  gap: 6px;
  max-width: 200px;
}

.user-role-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.user-arrow {
  color: var(--text-tertiary);
  font-size: 12px;
  flex-shrink: 0;
}

.app-content {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  min-height: 100vh;
}

.app-main {
  flex: 1;
  width: 100%;
  max-width: 1760px;
  margin: 0 auto;
  padding: 24px 32px 40px;
}

.app-footer {
  text-align: center;
  padding: 16px;
  font-size: 12px;
  color: var(--text-tertiary);
}

@media (max-width: 900px) {
  .app-sidebar { width: var(--sidebar-w-collapsed); padding: 12px 8px; }
  .app-brand__text,
  .app-nav__link span { display: none; }
  .app-nav__link { justify-content: center; padding: 10px; }
  .app-nav__link.is-active::before { display: none; }
  .user-meta { display: none; }
  .app-main { padding: 20px 16px 32px; }
}
</style>
