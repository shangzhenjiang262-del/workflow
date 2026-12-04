import { defineStore } from 'pinia'
import { ref } from 'vue'
import { getPool, updatePool } from '@/api/pool'
import { REQ_STATUS, REQ_DEFAULT } from '@/utils/status'

function uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

function isoNow() {
  return new Date().toISOString()
}

export const POOL_FIELDS = [
  { key: 'summary', label: '需求名称', group: 'core' },
  { key: 'status', label: '需求状态', group: 'core' },
  { key: 'priority', label: '优先级', group: 'core' },
  { key: 'business', label: '所属业务', group: 'core' },
  { key: 'type', label: '需求类型', group: 'core' },
  { key: 'requester', label: '提出人', group: 'core' },
  { key: 'product_owner', label: '对接产品', group: 'core' },
  { key: 'detail', label: '需求详述', group: 'content' },
  { key: 'value_note', label: '价值说明', group: 'content' },
  { key: 'submitted_at', label: '提出时间', group: 'schedule' },
  { key: 'expected_launch_at', label: '期望上线时间', group: 'schedule' },
  { key: 'iteration_version', label: '迭代版本', group: 'schedule' },
  { key: 'customized', label: '是否定制', group: 'schedule' },
  { key: 'internal_review', label: '是否内审', group: 'schedule' },
  { key: 'ui_involved', label: '是否涉及UI', group: 'schedule' },
  { key: 'mrd', label: 'MRD', group: 'schedule' },
  { key: 'cost_estimate', label: '成本预估', group: 'schedule' },
  { key: 'roi', label: 'ROI', group: 'schedule' },
  { key: 'prd_done_at', label: 'PRD完成时间', group: 'delivery' },
  { key: 'launched_at', label: '上线时间', group: 'delivery' },
  { key: 'prd_url', label: 'PRD地址', group: 'delivery' },
  { key: 'tapd_url', label: 'TAPD地址', group: 'delivery' },
  { key: 'remark', label: '备注', group: 'delivery' },
  { key: 'extra_remark', label: '附加备注', group: 'delivery' },
]

export const POOL_STATUS_OPTIONS = REQ_STATUS
export const POOL_STATUS_DEFAULT = REQ_DEFAULT
export const POOL_PRIORITY_OPTIONS = ['P0', 'P1', 'P2', 'P3']
export const POOL_TYPE_OPTIONS = ['新功能', '优化', '缺陷', '技术债', '其他']

export const usePoolStore = defineStore('pool', () => {
  const items = ref([])
  const loading = ref(false)

  async function load() {
    loading.value = true
    try {
      const data = await getPool()
      items.value = data.items || []
    } finally {
      loading.value = false
    }
  }

  async function save() {
    const data = await updatePool({ items: items.value })
    items.value = data.items || []
  }

  async function createItem(patch) {
    const item = { id: uuid(), created_at: isoNow(), updated_at: isoNow() }
    POOL_FIELDS.forEach((f) => {
      item[f.key] = patch[f.key] || ''
    })
    Object.assign(item, patch, { id: item.id, created_at: item.created_at, updated_at: isoNow() })
    if (!item.status) item.status = REQ_DEFAULT
    items.value.unshift(item)
    await save()
    return item
  }

  async function updateItem(id, patch) {
    const idx = items.value.findIndex((i) => i.id === id)
    if (idx === -1) return
    patch.updated_at = isoNow()
    Object.assign(items.value[idx], patch)
    await save()
  }

  async function deleteItem(id) {
    items.value = items.value.filter((i) => i.id !== id)
    await save()
  }

  function getItem(id) {
    return items.value.find((i) => i.id === id)
  }

  function uniqueValues(key) {
    const set = new Set()
    items.value.forEach((item) => {
      const v = (item[key] || '').trim()
      if (v) set.add(v)
    })
    return [...set].sort()
  }

  return { items, loading, load, save, createItem, updateItem, deleteItem, getItem, uniqueValues }
})
