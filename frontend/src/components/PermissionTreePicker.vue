<template>
  <div class="perm-picker">
    <div class="perm-presets">
      <span class="perm-presets__label">快捷模板：</span>
      <el-button
        v-for="(preset, key) in presets"
        :key="key"
        size="small"
        @click="applyPreset(key)"
      >
        {{ preset.label }}
      </el-button>
    </div>
    <el-tree
      ref="treeRef"
      :data="treeData"
      show-checkbox
      node-key="id"
      :props="treeProps"
      :default-checked-keys="checkedKeys"
      class="perm-tree"
      @check="onCheck"
    />
    <p class="perm-hint">已选 {{ checkedKeys.length }} 项权限；勾选「新建/编辑/删除」将自动包含对应「查看」。</p>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, nextTick } from 'vue'
import { permissionsApi } from '@/api/permissions'

const props = defineProps({
  modelValue: {
    type: Object,
    default: () => ({ version: 1, granted: [] }),
  },
})

const emit = defineEmits(['update:modelValue'])

const treeRef = ref()
const treeData = ref([])
const presets = ref({})
const checkedKeys = ref([])
const treeProps = { children: 'children', label: 'label' }
const leafSet = ref({})
const syncing = ref(false)

function normalizeGranted(list) {
  const out = {}
  ;(list || []).forEach((id) => {
    const s = String(id || '').trim()
    if (leafSet.value[s]) out[s] = true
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
  if (syncing.value || !treeRef.value) return
  const keys = treeRef.value.getCheckedKeys(true)
  checkedKeys.value = keys
  emitGranted(keys)
}

function applyPreset(key) {
  const preset = presets.value[key]
  if (!preset || !treeRef.value) return
  const keys = preset.granted || []
  syncing.value = true
  treeRef.value.setCheckedKeys(keys)
  checkedKeys.value = keys
  syncing.value = false
  emitGranted(keys)
}

function syncFromModel() {
  const granted = props.modelValue?.granted || []
  checkedKeys.value = [...granted]
  nextTick(() => {
    if (treeRef.value) {
      syncing.value = true
      treeRef.value.setCheckedKeys(checkedKeys.value)
      syncing.value = false
    }
  })
}

watch(
  () => props.modelValue,
  () => syncFromModel(),
  { deep: true }
)

onMounted(async () => {
  try {
    const data = await permissionsApi.getCatalog()
    treeData.value = data.tree || []
    presets.value = data.presets || {}
    const leaves = data.leaves || []
    const set = {}
    leaves.forEach((id) => {
      set[id] = true
    })
    leafSet.value = set
    if (!props.modelValue?.granted?.length && presets.value.viewer) {
      applyPreset('viewer')
    } else {
      syncFromModel()
    }
  } catch {
    treeData.value = []
  }
})
</script>

<style lang="scss" scoped>
.perm-picker {
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  padding: 12px;
  background: #fafafa;
}

.perm-presets {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.perm-presets__label {
  font-size: 13px;
  color: #6b7280;
}

.perm-tree {
  max-height: 320px;
  overflow: auto;
  background: #fff;
  border-radius: 6px;
  padding: 8px;
}

.perm-hint {
  margin: 10px 0 0;
  font-size: 12px;
  color: #9ca3af;
}
</style>
