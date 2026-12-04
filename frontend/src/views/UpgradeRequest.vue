<template>
  <div class="auth-page upgrade-page">
    <div class="auth-card upgrade-card">
      <div class="auth-card__icon">
        <el-icon :size="32"><MagicStick /></el-icon>
      </div>
      <h2 class="auth-card__title">申请升级到升级版</h2>
      <p class="auth-card__desc">
        升级版相对免费版增加「预览台 AI 助手」，可在原型预览中调用 AI 协助阅读 PRD、调整原型与批注。
      </p>

      <div v-if="loading" class="upgrade-loading">
        <el-skeleton :rows="3" animated />
      </div>

      <template v-else>
        <div v-if="auth.isPlus || auth.isPro" class="upgrade-state upgrade-state--ok">
          <el-icon><CircleCheckFilled /></el-icon>
          <span>当前账户已是 <b>{{ auth.planLabel }}</b>，可直接使用 AI 助手。</span>
        </div>

        <div v-else-if="!auth.isOwner" class="upgrade-state upgrade-state--info">
          <el-icon><InfoFilled /></el-icon>
          <span>子账号不能单独申请升级，请联系主账号统一调整。</span>
        </div>

        <div v-else-if="activeRequest" class="upgrade-state upgrade-state--pending">
          <el-icon><Loading /></el-icon>
          <div>
            <div><b>升级申请审核中</b></div>
            <div class="upgrade-meta">
              申请于 {{ formatTs(activeRequest.created_at) }}，目标套餐：{{ tierLabel(activeRequest.to_tier) }}
            </div>
            <div v-if="activeRequest.note" class="upgrade-meta">备注：{{ activeRequest.note }}</div>
          </div>
        </div>

        <el-form v-else :model="form" label-position="top" @submit.prevent>
          <el-form-item label="升级备注（可选）">
            <el-input
              v-model="form.note"
              type="textarea"
              :rows="4"
              maxlength="500"
              show-word-limit
              placeholder="可以简单说明使用场景，方便运营审核（不影响审批结果）"
            />
          </el-form-item>
          <el-form-item>
            <el-button type="primary" :loading="submitting" @click="onSubmit">提交申请</el-button>
            <el-button @click="goBack">返回</el-button>
          </el-form-item>
          <div class="upgrade-tips">
            提交后运营人员将在 1-2 个工作日内审批；审批通过后，刷新页面即可看到 AI 助手入口。
          </div>
        </el-form>
      </template>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { useAuthStore } from '@/stores/auth'
import { upgradeApi } from '@/api/upgrade'

const auth = useAuthStore()
const router = useRouter()
const loading = ref(true)
const submitting = ref(false)
const activeRequest = ref(null)
const form = reactive({ note: '' })

function tierLabel(t) {
  if (t === 'pro') return '专业版'
  if (t === 'plus') return '升级版'
  return '免费版'
}

function formatTs(s) {
  if (!s) return ''
  try { return new Date(s).toLocaleString('zh-CN', { hour12: false }) } catch (_e) { return s }
}

async function loadActive() {
  loading.value = true
  try {
    const data = await upgradeApi.getActive()
    activeRequest.value = data?.request || null
  } catch (e) {
    ElMessage.error(e?.message || '加载升级申请失败')
  } finally {
    loading.value = false
  }
}

async function onSubmit() {
  submitting.value = true
  try {
    const data = await upgradeApi.submit('plus', form.note)
    activeRequest.value = data?.request || null
    ElMessage.success('已提交升级申请，等待运营审核')
  } catch (e) {
    ElMessage.error(e?.message || '提交失败')
  } finally {
    submitting.value = false
  }
}

function goBack() {
  router.push('/dashboard')
}

onMounted(loadActive)
</script>

<style lang="scss" scoped>
.upgrade-card { max-width: 560px; }

.upgrade-loading { padding: 8px 0 4px; }

.upgrade-state {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 14px 16px;
  border-radius: var(--radius-md);
  font-size: 13.5px;
  line-height: 1.55;
  border: 1px solid;
}
.upgrade-state--ok {
  background: var(--success-soft);
  border-color: rgba(22, 163, 74, 0.2);
  color: #065f46;
}
.upgrade-state--info {
  background: var(--info-soft);
  border-color: rgba(2, 132, 199, 0.2);
  color: #1e40af;
}
.upgrade-state--pending {
  background: var(--warning-soft);
  border-color: rgba(217, 119, 6, 0.2);
  color: #854d0e;
}
.upgrade-meta {
  color: inherit;
  opacity: 0.8;
  font-size: 12px;
  margin-top: 4px;
}
.upgrade-tips {
  color: var(--text-tertiary);
  font-size: 12px;
  margin-top: 8px;
  line-height: 1.55;
}
</style>
