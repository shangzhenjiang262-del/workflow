/**
 * 将知识库文件列表按 storage_path 组装为目录树
 */

function sortNodes(nodes) {
  if (!nodes || !nodes.length) return
  nodes.sort((a, b) => {
    if (a.type !== b.type) return a.type === 'folder' ? -1 : 1
    return String(a.label).localeCompare(String(b.label), 'zh-CN')
  })
  nodes.forEach((n) => {
    if (n.children?.length) sortNodes(n.children)
  })
}

/**
 * @param {Array} files 知识库文件记录
 * @returns {Array} el-tree 根级 children
 */
/**
 * @param {Array} files
 * @param {{ stripTopFolder?: string }} options 详情页可去掉与当前知识库同名的顶层目录
 */
export function buildKnowledgeFileTree(files, options = {}) {
  const root = { id: '__root__', label: '', type: 'folder', children: [] }
  const stripTop = String(options.stripTopFolder || '').trim()

  ;(files || []).forEach((file) => {
    const normalized = String(file.storage_path || file.original_name || '')
      .replace(/\\/g, '/')
    const parts = normalized.split('/').filter(Boolean)
    if (!parts.length) {
      parts.push(file.original_name || '未命名')
    }

    let displayParts = parts
    if (parts[0] === 'knowledge' && parts.length >= 4) {
      displayParts = ['上传文件', ...parts.slice(3)]
    } else if (parts[0] === 'reference') {
      // 磁盘为 reference/{short_id}/...，树中去掉 reference 与租户 id，直接展示内容目录
      if (parts.length >= 2 && /^\d+$/.test(parts[1])) {
        displayParts = parts.slice(2)
      } else {
        displayParts = parts.slice(1)
      }
      if (!displayParts.length) {
        displayParts = [file.original_name || '未命名']
      }
    }

    if (stripTop && displayParts[0] === stripTop) {
      displayParts = displayParts.slice(1)
    }
    if (!displayParts.length) {
      displayParts = [file.original_name || '未命名']
    }

    let parent = root
    let pathKey = ''
    for (let i = 0; i < displayParts.length - 1; i++) {
      const seg = displayParts[i]
      pathKey = pathKey ? `${pathKey}/${seg}` : seg
      let folder = parent.children.find((c) => c.type === 'folder' && c.label === seg)
      if (!folder) {
        folder = {
          id: `dir:${pathKey}`,
          label: seg,
          type: 'folder',
          pathKey,
          children: [],
        }
        parent.children.push(folder)
      }
      parent = folder
    }

    const fileName = displayParts[displayParts.length - 1] || file.original_name
    parent.children.push({
      id: file.id,
      label: fileName,
      type: 'file',
      file,
    })
  })

  sortNodes(root.children)
  return root.children
}

/** 收集默认展开的节点 id（根目录 + 一级子目录） */
export function defaultExpandedKeys(tree, maxDepth = 2, depth = 0, keys = []) {
  if (!tree || depth >= maxDepth) return keys
  tree.forEach((node) => {
    if (node.type === 'folder') {
      keys.push(node.id)
      if (node.children?.length) {
        defaultExpandedKeys(node.children, maxDepth, depth + 1, keys)
      }
    }
  })
  return keys
}

/** 按关键词过滤树（保留匹配文件及其祖先目录） */
export function filterKnowledgeTree(tree, keyword) {
  const q = String(keyword || '')
    .trim()
    .toLowerCase()
  if (!q) return tree

  function walk(nodes) {
    const out = []
    nodes.forEach((node) => {
      if (node.type === 'file') {
        const name = String(node.label || '').toLowerCase()
        const path = String(node.file?.storage_path || '').toLowerCase()
        if (name.includes(q) || path.includes(q)) {
          out.push({ ...node })
        }
        return
      }
      const children = walk(node.children || [])
      if (children.length || String(node.label).toLowerCase().includes(q)) {
        out.push({ ...node, children })
      }
    })
    return out
  }

  return walk(tree)
}
