<template>
  <header class="nav" :class="{ scrolled: isScrolled }" id="nav">
    <div class="nav-inner">
      <!-- Logo -->
      <NuxtLink to="/" class="nav-logo">
        <div class="nav-logo-icon">
          <svg width="18" height="18" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24">
            <path d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0"/>
          </svg>
        </div>
        <div class="nav-logo-text">产品经理 <span>AI 工作台</span></div>
      </NuxtLink>

      <!-- Links -->
      <nav class="nav-links">
        <NuxtLink to="/" class="nav-link" :class="{ active: route.path === '/' }">产品</NuxtLink>
        <NuxtLink to="/features" class="nav-link" :class="{ active: route.path === '/features' }">功能</NuxtLink>
        <NuxtLink to="/prototype-preview" class="nav-link" :class="{ active: route.path === '/prototype-preview' }">原型台</NuxtLink>
        <NuxtLink to="/pricing" class="nav-link" :class="{ active: route.path === '/pricing' }">定价</NuxtLink>
        <NuxtLink to="/blog" class="nav-link" :class="{ active: route.path === '/blog' }">博客</NuxtLink>
        <NuxtLink to="/about" class="nav-link" :class="{ active: route.path === '/about' }">关于</NuxtLink>
        <NuxtLink to="/faq" class="nav-link" :class="{ active: route.path === '/faq' }">FAQ</NuxtLink>
      </nav>

      <!-- Actions -->
      <div class="nav-actions">
        <template v-if="isLoggedIn">
          <a :href="workbenchUrl" class="nav-cta">工作台</a>
        </template>
        <template v-else>
          <NuxtLink to="/login" class="nav-login">登录</NuxtLink>
          <NuxtLink to="/register" class="nav-cta">免费开始</NuxtLink>
        </template>
      </div>

      <!-- Mobile menu button -->
      <button class="nav-menu-btn" :class="{ open: mobileOpen }" @click="mobileOpen = !mobileOpen" aria-label="菜单">
        <svg v-if="!mobileOpen" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
          <line x1="3" y1="6" x2="21" y2="6"/><line x1="3" y1="12" x2="21" y2="12"/><line x1="3" y1="18" x2="21" y2="18"/>
        </svg>
        <svg v-else width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
          <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    </div>

    <!-- Mobile menu -->
    <Transition name="slide-down">
      <div v-if="mobileOpen" class="mobile-menu">
        <NuxtLink to="/" class="mobile-link" @click="mobileOpen = false">产品</NuxtLink>
        <NuxtLink to="/features" class="mobile-link" @click="mobileOpen = false">功能</NuxtLink>
        <NuxtLink to="/prototype-preview" class="mobile-link" @click="mobileOpen = false">原型台</NuxtLink>
        <NuxtLink to="/pricing" class="mobile-link" @click="mobileOpen = false">定价</NuxtLink>
        <NuxtLink to="/blog" class="mobile-link" @click="mobileOpen = false">博客</NuxtLink>
        <NuxtLink to="/about" class="mobile-link" @click="mobileOpen = false">关于</NuxtLink>
        <NuxtLink to="/faq" class="mobile-link" @click="mobileOpen = false">FAQ</NuxtLink>
        <div class="mobile-divider"></div>
        <template v-if="isLoggedIn">
          <a :href="workbenchUrl" class="mobile-cta" @click="mobileOpen = false">工作台</a>
        </template>
        <template v-else>
          <NuxtLink to="/login" class="mobile-link" @click="mobileOpen = false">登录</NuxtLink>
          <NuxtLink to="/register" class="mobile-cta" @click="mobileOpen = false">免费开始</NuxtLink>
        </template>
      </div>
    </Transition>
  </header>
</template>

<script setup lang="ts">
const route = useRoute()
const { isLoggedIn, consoleEntryUrl } = usePmAuth()
const workbenchUrl = computed(() => consoleEntryUrl('/dashboard'))
const isScrolled = ref(false)
const mobileOpen = ref(false)

onMounted(() => {
  window.addEventListener('scroll', () => {
    isScrolled.value = window.scrollY > 20
  })
})

// 路由切换时关闭移动端菜单
watch(() => route.path, () => {
  mobileOpen.value = false
})
</script>

<style scoped>
.nav {
  position: fixed; top: 0; left: 0; right: 0; z-index: 200;
  height: 64px;
  background: rgba(255,255,255,.8);
  backdrop-filter: blur(16px) saturate(180%);
  -webkit-backdrop-filter: blur(16px) saturate(180%);
  border-bottom: 1px solid rgba(226,232,240,.8);
  transition: background .3s, box-shadow .3s;
}
.nav.scrolled {
  background: rgba(255,255,255,.96);
  box-shadow: 0 1px 24px rgba(0,0,0,.06);
}
.nav-inner {
  display: flex; align-items: center; justify-content: space-between;
  height: 100%; max-width: 1200px; margin: 0 auto; padding: 0 32px;
}
.nav-logo { display: flex; align-items: center; gap: 10px; }
.nav-logo-icon {
  width: 34px; height: 34px; border-radius: 10px;
  background: linear-gradient(135deg, var(--primary-600), #0ea5e9);
  display: flex; align-items: center; justify-content: center;
  box-shadow: 0 2px 8px rgba(37,99,235,.35);
}
.nav-logo-text { font-size: 20px; font-weight: 800; color: var(--gray-900); letter-spacing: -.02em; }
.nav-logo-text span { color: var(--primary-600); }

.nav-links { display: flex; align-items: center; gap: 4px; }
.nav-link {
  position: relative; padding: 8px 14px; border-radius: var(--radius-md);
  font-size: 14px; font-weight: 500; color: var(--gray-600);
  transition: color .15s, background .15s;
}
.nav-link:hover { color: var(--gray-900); background: var(--gray-100); }
.nav-link.active { color: var(--primary-600); font-weight: 600; }
.nav-link.active::after {
  content: ''; position: absolute; bottom: -17px; left: 50%; transform: translateX(-50%);
  width: 20px; height: 2px; background: var(--primary-600); border-radius: 1px;
}

.nav-actions { display: flex; align-items: center; gap: 10px; }
.nav-login {
  padding: 8px 16px; font-size: 14px; font-weight: 500;
  color: var(--gray-600); border-radius: var(--radius-md);
  transition: color .15s, background .15s;
}
.nav-login:hover { color: var(--primary-600); background: var(--primary-50); }
.nav-cta {
  padding: 9px 18px; font-size: 14px; font-weight: 600;
  background: var(--primary-600); color: #fff;
  border-radius: var(--radius-md); border: none; cursor: pointer;
  box-shadow: 0 2px 8px rgba(37,99,235,.3);
  transition: all .18s;
}
.nav-cta:hover { background: var(--primary-700); box-shadow: 0 4px 16px rgba(37,99,235,.4); transform: translateY(-1px); }

.nav-menu-btn {
  display: none; padding: 6px; border: none; background: none;
  cursor: pointer; color: var(--gray-700); border-radius: var(--radius-md);
}
.nav-menu-btn:hover { background: var(--gray-100); }

.mobile-menu {
  position: absolute; top: 64px; left: 0; right: 0;
  background: #fff; border-bottom: 1px solid var(--gray-200);
  padding: 12px 24px 16px;
  box-shadow: 0 8px 24px rgba(0,0,0,.08);
  display: flex; flex-direction: column; gap: 2px;
}
.mobile-link {
  padding: 10px 12px; font-size: 15px; font-weight: 500;
  color: var(--gray-700); border-radius: var(--radius-md);
  transition: background .15s;
}
.mobile-link:hover { background: var(--gray-50); }
.mobile-divider { height: 1px; background: var(--gray-100); margin: 6px 0; }
.mobile-cta {
  display: block; text-align: center;
  padding: 12px; font-size: 15px; font-weight: 600;
  color: #fff; background: var(--primary-600); border-radius: 10px;
  margin-top: 4px;
}

.slide-down-enter-active,
.slide-down-leave-active { transition: all .2s ease; }
.slide-down-enter-from,
.slide-down-leave-to { opacity: 0; transform: translateY(-8px); }

@media (max-width: 768px) {
  .nav-links, .nav-actions { display: none; }
  .nav-menu-btn { display: flex; }
  .nav-inner { padding: 0 20px; }
}
</style>
