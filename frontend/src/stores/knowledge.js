import { defineStore } from 'pinia'
import { ref } from 'vue'
import {
  getKnowledgeBases,
  createKnowledgeBase,
  updateKnowledgeBase,
  deleteKnowledgeBase,
  getKnowledgeFiles,
  deleteKnowledgeFile,
  uploadKnowledgeFile,
  extractKnowledgeZip,
} from '@/api/knowledge'

export const useKnowledgeStore = defineStore('knowledge', () => {
  const bases = ref([])
  const loading = ref(false)
  const files = ref([])
  const filesLoading = ref(false)

  async function loadBases() {
    loading.value = true
    try {
      const data = await getKnowledgeBases()
      bases.value = data.items || []
    } finally {
      loading.value = false
    }
  }

  async function createBase(payload) {
    const data = await createKnowledgeBase(payload)
    await loadBases()
    return data.item
  }

  async function updateBase(id, payload) {
    const data = await updateKnowledgeBase(id, payload)
    await loadBases()
    return data.item
  }

  async function removeBase(id) {
    await deleteKnowledgeBase(id)
    bases.value = bases.value.filter((b) => b.id !== id)
  }

  async function loadFiles(kbId) {
    filesLoading.value = true
    try {
      const data = await getKnowledgeFiles(kbId)
      files.value = data.items || []
    } finally {
      filesLoading.value = false
    }
  }

  async function removeFile(kbId, fileId) {
    await deleteKnowledgeFile(kbId, fileId)
    files.value = files.value.filter((f) => f.id !== fileId)
  }

  async function uploadFile(kbId, file, opts) {
    const data = await uploadKnowledgeFile(kbId, file, opts)
    if (data.item) {
      files.value.unshift(data.item)
    }
    return data.item
  }

  // 上传 zip 由服务端解压；返回 { imported, skipped, items }
  async function importZip(kbId, file, opts) {
    const data = await extractKnowledgeZip(kbId, file, opts)
    if (Array.isArray(data.items) && data.items.length) {
      files.value.unshift(...data.items)
    }
    return data
  }

  return {
    bases,
    loading,
    files,
    filesLoading,
    loadBases,
    createBase,
    updateBase,
    removeBase,
    loadFiles,
    removeFile,
    uploadFile,
    importZip,
  }
})
