<template>
  <div class="upgrade-page">
    <div class="page-header">
      <h2>升级申请</h2>
      <el-radio-group v-model="filterStatus" @change="loadList">
        <el-radio-button label="pending">待处理</el-radio-button>
        <el-radio-button label="approved">已批准</el-radio-button>
        <el-radio-button label="rejected">已驳回</el-radio-button>
        <el-radio-button label="">全部</el-radio-button>
      </el-radio-group>
    </div>

    <el-card shadow="never">
      <el-table :data="list" v-loading="loading" stripe border size="default" style="width:100%">
        <el-table-column label="客户" min-width="200">
          <template #default="{ row }">
            <div class="cell-account">{{ row.customer_account }}</div>
            <div class="cell-name">{{ row.customer_name }}</div>
          </template>
        </el-table-column>
        <el-table-column label="当前套餐" width="100" align="center">
          <template #default="{ row }">
            <el-tag :type="planTagType(row.from_tier)">{{ planLabel(row.from_tier) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="目标套餐" width="100" align="center">
          <template #default="{ row }">
            <el-tag :type="planTagType(row.to_tier)">{{ planLabel(row.to_tier) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="note" label="用户备注" min-width="200">
          <template #default="{ row }">{{ row.note || '—' }}</template>
        </el-table-column>
        <el-table-column label="状态" width="100" align="center">
          <template #default="{ row }">
            <el-tag :type="statusTagType(row.status)">{{ statusLabel(row.status) }}</el-tag>
          </template>
        </el-table-column>
        <el-table-column label="申请时间" width="170">
          <template #default="{ row }">{{ formatTime(row.created_at) }}</template>
        </el-table-column>
        <el-table-column label="审批时间" width="170">
          <template #default="{ row }">{{ formatTime(row.reviewed_at) || '—' }}</template>
        </el-table-column>
        <el-table-column label="审批备注" min-width="160">
          <template #default="{ row }">{{ row.review_note || '—' }}</template>
        </el-table-column>
        <el-table-column label="操作" width="180" fixed="right">
          <template #default="{ row }">
            <template v-if="row.status === 'pending'">
              <el-button size="small" type="success" link @click="openReview(row, 'approve')">批准</el-button>
              <el-button size="small" type="danger" link @click="openReview(row, 'reject')">驳回</el-button>
            </template>
            <span v-else class="cell-empty">—</span>
          </template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-dialog v-model="reviewVisible" :title="reviewMode === 'approve' ? '批准升级申请' : '驳回升级申请'" width="420px" destroy-on-close>
      <div class="review-body">
        <p>
          客户：<b>{{ activeRow?.customer_account }}</b><br />
          目标套餐：<el-tag :type="planTagType(activeRow?.to_tier)">{{ planLabel(activeRow?.to_tier) }}</el-tag>
        </p>
        <el-form>
          <el-form-item label="审批备注（可选）">
            <el-input v-model="reviewNote" type="textarea" :rows="3" maxlength="500" show-word-limit />
          </el-form-item>
        </el-form>
      </div>
      <template #footer>
        <el-button @click="reviewVisible = false">取消</el-button>
        <el-button :type="reviewMode === 'approve' ? 'success' : 'danger'" :loading="submitting" @click="submitReview">
          {{ reviewMode === 'approve' ? '批准并切换套餐' : '驳回申请' }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { ref, onMounted } from 'vue'
import request from '@/api/request'
import { ElMessage } from 'element-plus'

const list = ref([])
const loading = ref(false)
const filterStatus = ref('pending')
const reviewVisible = ref(false)
const reviewMode = ref('approve')
const reviewNote = ref('')
const activeRow = ref(null)
const submitting = ref(false)

function planLabel(t) {
  if (t === 'pro') return '专业版'
  if (t === 'plus') return '升级版'
  return '免费版'
}

function planTagType(t) {
  if (t === 'pro') return 'warning'
  if (t === 'plus') return 'success'
  return 'info'
}

function statusLabel(s) {
  if (s === 'pending') return '待处理'
  if (s === 'approved') return '已批准'
  if (s === 'rejected') return '已驳回'
  return s || '—'
}

function statusTagType(s) {
  if (s === 'pending') return 'warning'
  if (s === 'approved') return 'success'
  if (s === 'rejected') return 'danger'
  return 'info'
}

function formatTime(iso) {
  if (!iso) return ''
  return String(iso).replace('T', ' ').replace(/\.\d+Z$/, '')
}

async function loadList() {
  loading.value = true
  try {
    const url = filterStatus.value
      ? `/api/admin/plan-upgrade-requests?status=${encodeURIComponent(filterStatus.value)}`
      : '/api/admin/plan-upgrade-requests'
    const data = await request.get(url)
    list.value = data?.requests || []
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || '加载升级申请失败')
  } finally {
    loading.value = false
  }
}

function openReview(row, mode) {
  activeRow.value = row
  reviewMode.value = mode
  reviewNote.value = ''
  reviewVisible.value = true
}

async function submitReview() {
  if (!activeRow.value) return
  submitting.value = true
  try {
    const path = reviewMode.value === 'approve' ? 'approve' : 'reject'
    await request.post(`/api/admin/plan-upgrade-requests/${activeRow.value.id}/${path}`, {
      review_note: reviewNote.value,
    })
    ElMessage.success(reviewMode.value === 'approve' ? '已批准并切换套餐' : '已驳回')
    reviewVisible.value = false
    loadList()
  } catch (e) {
    ElMessage.error(e?.response?.data?.error || '操作失败')
  } finally {
    submitting.value = false
  }
}

onMounted(loadList)
</script>

<style lang="scss" scoped>
.upgrade-page {
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  h2 { font-size: 20px; font-weight: 700; color: #303133; margin: 0; }
}
.cell-account { font-weight: 600; color: #303133; }
.cell-name { font-size: 12px; color: #909399; margin-top: 2px; }
.cell-empty { color: #c0c4cc; }
.review-body p { margin: 0 0 12px; line-height: 1.7; }
</style>
