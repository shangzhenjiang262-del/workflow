import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { getWorkspace, updateWorkspace } from '@/api/workspace'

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

function sortBySortValue(list) {
  return [...list].sort((a, b) => {
    const sv = (b.sort_value || 0) - (a.sort_value || 0)
    if (sv !== 0) return sv
    return (b.created_at || '').localeCompare(a.created_at || '')
  })
}

export const useWorkspaceStore = defineStore('workspace', () => {
  const productLines = ref([])
  const iterations = ref([])
  const documents = ref([])
  const settings = ref({ current_iteration_id: '' })
  const loading = ref(false)

  const currentIterationId = computed(() => settings.value.current_iteration_id || '')

  const sortedProductLines = computed(() => sortBySortValue(productLines.value))
  const sortedIterations = computed(() => sortBySortValue(iterations.value))

  async function load() {
    loading.value = true
    try {
      const data = await getWorkspace()
      productLines.value = data.productLines || []
      iterations.value = data.iterations || []
      documents.value = data.documents || []
      settings.value = data.settings || {}
    } finally {
      loading.value = false
    }
  }

  async function save() {
    const data = await updateWorkspace({
      productLines: productLines.value,
      iterations: iterations.value,
      documents: documents.value,
      settings: settings.value,
    })
    productLines.value = data.productLines || []
    iterations.value = data.iterations || []
    documents.value = data.documents || []
    settings.value = data.settings || {}
  }

  // ========= 产品线 CRUD =========

  async function addProductLine(name, code = '', sortValue = 0) {
    productLines.value.push({
      id: uuid(),
      name: name || '新产品线',
      code: code,
      created_at: isoNow(),
      sort_value: sortValue,
    })
    await save()
  }

  async function updateProductLine(id, patch) {
    const idx = productLines.value.findIndex((p) => p.id === id)
    if (idx === -1) return
    Object.assign(productLines.value[idx], patch)
    await save()
  }

  async function deleteProductLine(id) {
    if (productLines.value.length <= 1) {
      throw new Error('至少保留一条产品线')
    }
    const hasDoc = documents.value.some((d) => {
      if (d.product_line_id === id) return true
      const ids = Array.isArray(d.product_line_ids)
        ? d.product_line_ids
        : (d.product_line_ids || '').split(',').filter(Boolean)
      return ids.includes(id)
    })
    if (hasDoc) {
      throw new Error('该产品线下有关联文档，无法删除')
    }
    productLines.value = productLines.value.filter((p) => p.id !== id)
    await save()
  }

  // ========= 迭代 CRUD =========

  async function addIteration(name, note = '', sortValue = 0, status = '规划中') {
    iterations.value.push({
      id: uuid(),
      name: name || '新迭代',
      note: note,
      created_at: isoNow(),
      sort_value: sortValue,
      status: status || '规划中',
    })
    await save()
  }

  async function updateIteration(id, patch) {
    const idx = iterations.value.findIndex((i) => i.id === id)
    if (idx === -1) return
    Object.assign(iterations.value[idx], patch)
    await save()
  }

  async function deleteIteration(id) {
    if (iterations.value.length <= 1) {
      throw new Error('至少保留一个迭代')
    }
    const hasDoc = documents.value.some((d) => d.iteration_id === id)
    if (hasDoc) {
      throw new Error('该迭代下有关联文档，无法删除')
    }
    iterations.value = iterations.value.filter((i) => i.id !== id)
    await save()
  }

  function setCurrentIteration(iterationId) {
    settings.value.current_iteration_id = iterationId
  }

  // ========= 文档 CRUD =========

  async function createDocument({ title, iterationId, productLineIds, poolItemIds, bodyMd, backgroundMd, status }) {
    const plIds = Array.isArray(productLineIds) ? productLineIds : [productLineIds || '']
    const piIds = Array.isArray(poolItemIds) ? poolItemIds : poolItemIds ? [poolItemIds] : []
    const doc = {
      id: uuid(),
      title: title || '未命名需求文档',
      iteration_id: iterationId || currentIterationId.value || (iterations.value[0] && iterations.value[0].id) || '',
      product_line_id: plIds[0] || (productLines.value[0] && productLines.value[0].id) || '',
      product_line_ids: plIds,
      pool_item_id: piIds[0] || '',
      pool_item_ids: piIds,
      body_md: bodyMd || '',
      background_md: backgroundMd || '',
      status: status || '草稿',
      updated_at: isoNow(),
    }
    documents.value.push(doc)
    await save()
    return doc
  }

  async function updateDocument(id, patch) {
    const idx = documents.value.findIndex((d) => d.id === id)
    if (idx === -1) return
    if (patch.product_line_ids) {
      patch.product_line_id = patch.product_line_ids[0] || documents.value[idx].product_line_id
    }
    if (patch.pool_item_ids) {
      patch.pool_item_id = patch.pool_item_ids[0] || ''
    }
    patch.updated_at = isoNow()
    Object.assign(documents.value[idx], patch)
    await save()
  }

  async function deleteDocument(id) {
    documents.value = documents.value.filter((d) => d.id !== id)
    await save()
  }

  // ========= 辅助 =========

  function groupDocumentsByProductLine(iterationId) {
    const groups = {}
    productLines.value.forEach((pl) => {
      groups[pl.id] = { productLine: pl, docs: [] }
    })
    documents.value.forEach((doc) => {
      if (iterationId && doc.iteration_id !== iterationId) return
      const plIds = Array.isArray(doc.product_line_ids)
        ? doc.product_line_ids
        : (doc.product_line_ids || doc.product_line_id || '').split(',').filter(Boolean)
      plIds.forEach((plId) => {
        if (groups[plId]) groups[plId].docs.push(doc)
      })
    })
    return groups
  }

  function groupDocumentsByIteration() {
    const groups = {}
    iterations.value.forEach((it) => {
      groups[it.id] = { iteration: it, docs: [] }
    })
    documents.value.forEach((doc) => {
      if (groups[doc.iteration_id]) {
        groups[doc.iteration_id].docs.push(doc)
      }
    })
    return groups
  }

  function getPoolItemUsage(excludeDocId) {
    const map = {}
    documents.value.forEach((d) => {
      if (d.id === excludeDocId) return
      const ids = Array.isArray(d.pool_item_ids)
        ? d.pool_item_ids
        : (d.pool_item_ids || d.pool_item_id || '').split(',').filter(Boolean)
      ids.forEach((pid) => {
        map[pid] = d.title || '未命名文档'
      })
    })
    return map
  }

  return {
    productLines,
    iterations,
    documents,
    settings,
    loading,
    currentIterationId,
    sortedProductLines,
    sortedIterations,
    load,
    save,
    addProductLine,
    updateProductLine,
    deleteProductLine,
    addIteration,
    updateIteration,
    deleteIteration,
    setCurrentIteration,
    createDocument,
    updateDocument,
    deleteDocument,
    groupDocumentsByProductLine,
    groupDocumentsByIteration,
    getPoolItemUsage,
  }
})
