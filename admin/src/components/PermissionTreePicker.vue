<template>
  <div class="perm-picker">
    <div class="perm-presets">
      <span class="perm-presets__label">快捷模板：</span>
      <el-button v-for="(preset, key) in presets" :key="key" size="small" @click="applyPreset(key)">
        {{ preset.label }}
      </el-button>
    </div>
    <el-tree
      ref="treeRef"
      :data="treeData"
      show-checkbox
      node-key="id"
      :props="treeProps"
      class="perm-tree"
      @check="onCheck"
    />
    <p class="perm-hint">已选 {{ checkedKeys.length }} 项权限</p>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, nextTick } from 'vue'
import request from '@/api/request'

const props = defineProps({
  modelValue: { type: Object, default: () => ({ version: 1, granted: [] }) },
})
const emit = defineEmits(['update:modelValue'])

const treeRef = ref()
const treeData = ref([])
const presets = ref({})
const checkedKeys = ref([])
const treeProps = { children: 'children', label: 'label' }
const leafSet = ref({})
let syncing = false

function normalizeGranted(list) {
  const out = {}
  ;(list || []).forEach((id) => {
    if (leafSet.value[id]) out[id] = true
  })
  Object.keys(out).forEach((id) => {
    if (id.endsWith('.create') || id.endsWith('.edit') || id.endsWith('.delete')) {
      const parts = id.split('.')
      parts[parts.length - 1] = 'view'
      const v = parts.join('.')
      if (leafSet.value[v]) out[v] = true
    }
  })
  return Object.keys(out).sort()
}

function emitGranted(keys) {
  emit('update:modelValue', { version: 1, granted: normalizeGranted(keys) })
}

function onCheck() {
  if (syncing || !treeRef.value) return
  const keys = treeRef.value.getCheckedKeys(true)
  checkedKeys.value = keys
  emitGranted(keys)
}

function applyPreset(key) {
  const preset = presets.value[key]
  if (!preset || !treeRef.value) return
  syncing = true
  treeRef.value.setCheckedKeys(preset.granted || [])
  checkedKeys.value = preset.granted || []
  syncing = false
  emitGranted(checkedKeys.value)
}

function syncFromModel() {
  checkedKeys.value = [...(props.modelValue?.granted || [])]
  nextTick(() => {
    if (treeRef.value) {
      syncing = true
      treeRef.value.setCheckedKeys(checkedKeys.value)
      syncing = false
    }
  })
}

watch(() => props.modelValue, syncFromModel, { deep: true })

onMounted(async () => {
  const data = await request.get('/api/admin/permissions/catalog')
  treeData.value = data.tree || []
  presets.value = data.presets || {}
  const set = {}
  ;(data.leaves || []).forEach((id) => { set[id] = true })
  leafSet.value = set
  if (!props.modelValue?.granted?.length && presets.value.viewer) applyPreset('viewer')
  else syncFromModel()
})
</script>

<style scoped>
.perm-picker { border: 1px solid #ebeef5; border-radius: 8px; padding: 12px; background: #fafafa; }
.perm-presets { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; align-items: center; }
.perm-presets__label { font-size: 13px; color: #909399; }
.perm-tree { max-height: 280px; overflow: auto; background: #fff; padding: 8px; border-radius: 6px; }
.perm-hint { margin: 8px 0 0; font-size: 12px; color: #909399; }
</style>
