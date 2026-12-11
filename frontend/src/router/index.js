import { createRouter, createWebHistory } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import { devWebsiteUrl } from '@/utils/devOrigin'
import { ElMessage } from 'element-plus'

const routes = [
  {
    path: '/login',
    name: 'Login',
    component: () => import('@/views/Login.vue'),
    meta: { public: true, hideShell: true },
  },
  {
    path: '/subscription-required',
    name: 'SubscriptionRequired',
    component: () => import('@/views/SubscriptionRequired.vue'),
    meta: { public: true },
  },
  {
    path: '/',
    name: 'Home',
    redirect: '/dashboard',
  },
  {
    path: '/dashboard',
    name: 'Dashboard',
    component: () => import('@/views/Home.vue'),
    meta: { permAny: ['dashboard.home.view'] },
  },
  {
    path: '/docs',
    name: 'DocList',
    component: () => import('@/views/DocList.vue'),
    meta: { permAny: ['docs.document.view', 'docs.product_line.view', 'docs.iteration.view'] },
  },
  {
    path: '/docs/:id/edit',
    name: 'DocEdit',
    component: () => import('@/views/DocEdit.vue'),
    meta: { permAny: ['docs.document.view'] },
  },
  {
    path: '/product-lines',
    name: 'ProductLines',
    component: () => import('@/views/ProductLines.vue'),
    meta: { permAny: ['docs.product_line.view'] },
  },
  {
    path: '/iterations',
    name: 'Iterations',
    component: () => import('@/views/Iterations.vue'),
    meta: { permAny: ['docs.iteration.view'] },
  },
  {
    path: '/pool',
    name: 'Pool',
    component: () => import('@/views/Pool.vue'),
    meta: { permAny: ['pool.item.view'] },
  },
  {
    path: '/knowledge',
    name: 'KnowledgeList',
    component: () => import('@/views/KnowledgeList.vue'),
    meta: { permAny: ['knowledge.base.view'] },
  },
  {
    path: '/knowledge/:id',
    name: 'KnowledgeDetail',
    component: () => import('@/views/KnowledgeDetail.vue'),
    meta: { permAny: ['knowledge.base.view'] },
  },
  {
    path: '/mcp',
    name: 'McpIntegration',
    component: () => import('@/views/McpIntegration.vue'),
    meta: { permAny: ['mcp.integration.view'] },
  },
  {
    path: '/ai-settings',
    name: 'AiAssistantSettings',
    component: () => import('@/views/AiAssistantSettings.vue'),
    meta: {
      permAny: ['prd.prototype.ai_assistant.chat', 'prd.prototype.ai_assistant.edit'],
    },
  },
  {
    path: '/notifications',
    name: 'WechatNotification',
    component: () => import('@/views/WechatNotification.vue'),
    meta: { permAny: ['settings.wechat.view'] },
  },
  {
    path: '/sso-binding',
    name: 'SsoBinding',
    component: () => import('@/views/SsoBinding.vue'),
  },
  {
    path: '/team',
    name: 'TeamMembers',
    component: () => import('@/views/TeamMembers.vue'),
    meta: { requiresProOwner: true },
  },
  {
    path: '/upgrade',
    name: 'UpgradeRequest',
    component: () => import('@/views/UpgradeRequest.vue'),
  },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
})

router.beforeEach(async (to) => {
  if (to.meta.public) return true

  const auth = useAuthStore()
  if (!auth.isLoggedIn) {
    window.location.href = `${devWebsiteUrl()}/login`
    return false
  }

  if (!auth.user?.plan_tier) {
    await auth.validateAndLoad()
  }

  if (to.meta.requiresProOwner && !auth.canManageTeam) {
    return { path: '/dashboard' }
  }

  if (to.meta.permAny && !auth.canAny(...to.meta.permAny)) {
    ElMessage.warning('当前账号无权限访问该页面')
    return { path: '/dashboard' }
  }

  return true
})

export default router
