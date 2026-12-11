<template>
  <div class="auth-page">
    <div class="auth-card">
      <div class="auth-card__icon">
        <el-icon :size="44"><Unlock /></el-icon>
      </div>
      <h2 class="auth-card__title">注册成功，等待开通</h2>
      <p class="auth-card__desc">
        你的账户已创建成功。管理员将在审核后为你开通工作台订阅，届时你将收到通知邮件。
      </p>
      <div class="sub-info">
        <el-icon><User /></el-icon>
        <span>{{ auth.displayName || '—' }}</span>
      </div>
      <div class="auth-card__actions">
        <el-button type="primary" @click="goToWebsite">返回官网</el-button>
        <el-button @click="auth.logout()">退出</el-button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { useAuthStore } from '@/stores/auth'
import { devWebsiteUrl } from '@/utils/devOrigin'

const auth = useAuthStore()

function goToWebsite() {
  window.location.href = devWebsiteUrl()
}
</script>

<style lang="scss" scoped>
.sub-info {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  background: var(--brand-soft);
  border-radius: var(--radius-md);
  padding: 12px 16px;
  font-size: 13.5px;
  color: var(--brand-active);
  font-weight: 500;
}
</style>
