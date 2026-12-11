// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',

  devServer: {
    host: '0.0.0.0',
  },

  devtools: { enabled: true },

  // SSR 服务端渲染（默认开启，显式声明）
  ssr: true,

  modules: [
    '@element-plus/nuxt',
  ],

  elementPlus: {
    importStyle: 'scss',
  },

  css: [
    '~/assets/css/element-plus-overrides.css',
    '~/assets/css/main.css',
  ],

  vite: {
    server: {
      host: '0.0.0.0',
      strictPort: true,
    },
    css: {
      preprocessorOptions: {
        scss: {
          additionalData: `@use "~/assets/css/element-theme.scss" as *;`,
        },
      },
    },
  },

  runtimeConfig: {
    // server-only（不会暴露到浏览器）
    ssoExchangeSecret: process.env.SSO_EXCHANGE_SECRET || '',
    pmServerInternalOrigin: process.env.PM_SERVER_INTERNAL_ORIGIN || 'http://127.0.0.1:3765',
    ssoMock: process.env.NUXT_SSO_MOCK === '1',
    public: {
      apiBase: process.env.NUXT_PUBLIC_API_BASE || 'http://127.0.0.1:3765/api/',
      consoleUrl: process.env.NUXT_PUBLIC_CONSOLE_URL || 'http://127.0.0.1:5173',
      ssoProjectId: process.env.NUXT_PUBLIC_SSO_PROJECT_ID || '',
      ssoBaseUrl: process.env.NUXT_PUBLIC_SSO_BASE_URL || 'https://sso.xiaoxitech.com',
      siteOrigin: process.env.NUXT_PUBLIC_SITE_ORIGIN || 'http://127.0.0.1:4000',
    },
  },

  app: {
    head: {
      charset: 'utf-8',
      viewport: 'width=device-width, initial-scale=1',
      title: '产品经理 AI 工作台 — 需求文档与需求池协作',
      meta: [
        { name: 'description', content: '面向产品经理的 AI 原生工作台：需求文档、需求池、竞品分析与原型预览，订阅即用。' },
      ],
      link: [
        { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&display=swap' },
      ],
    },
  },
})
