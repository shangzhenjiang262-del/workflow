import path from 'node:path';
import { getPrototypePath, getPrdPath } from '../utils/paths.js';
import { writeFileSafe, fileExists, readFileIfExists } from '../utils/fs.js';
import { assertWorkspaceId } from '../utils/tenant.js';

export interface ScaffoldResult {
  success: boolean;
  filePath: string;
  action: 'created' | 'skipped';
  message: string;
}

/**
 * 生成 HTML 原型骨架（基于 skill 规则的模板，不暴露 skill 原文）
 */
export async function scaffoldPrototype(
  workspaceId: string,
  requirement: string,
  pageName: string,
  brand?: string
): Promise<ScaffoldResult> {
  assertWorkspaceId(workspaceId);
  const filename = pageName.endsWith('.html') ? pageName : `${pageName}.html`;
  const filePath = getPrototypePath(workspaceId, requirement, filename);

  if (await fileExists(filePath)) {
    return {
      success: false,
      filePath,
      action: 'skipped',
      message: '文件已存在，请使用 write_requirement_file 更新',
    };
  }

  const title = pageName.replace(/\.html$/, '');
  const brandLabel = brand || '品牌';

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${title}</title>
  <style>
    :root {
      --primary: #2563eb;
      --accent: #10b981;
      --warning: #f59e0b;
      --danger: #ef4444;
      --bg: #f8fafc;
      --border: #e2e8f0;
      --text: #0f172a;
      --muted: #64748b;
      --surface: #ffffff;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: Inter, "Microsoft YaHei", Arial, sans-serif;
      color: var(--text);
      background: var(--bg);
    }
    .prototype-shell {
      min-height: 100vh;
      display: grid;
      grid-template-columns: 220px minmax(0, 1fr) 320px;
    }
    .side, .annotations {
      background: var(--surface);
      border-right: 1px solid var(--border);
      padding: 24px;
    }
    .annotations {
      border-right: 0;
      border-left: 1px solid var(--border);
    }
    .main { padding: 32px; }
    .nav-link {
      display: block;
      padding: 10px 12px;
      border-radius: 8px;
      color: var(--muted);
      text-decoration: none;
      margin-bottom: 8px;
    }
    .nav-link.is-active {
      color: var(--primary);
      background: #eff6ff;
      font-weight: 700;
    }
    .panel {
      background: var(--surface);
      border: 1px solid var(--border);
      border-radius: 16px;
      padding: 24px;
      box-shadow: 0 16px 40px rgba(15, 23, 42, 0.08);
    }
    .proto-screen { display: none; }
    .proto-screen.is-active { display: block; }
    .screen-nav {
      position: fixed;
      bottom: 0;
      left: 220px;
      right: 320px;
      background: var(--surface);
      border-top: 1px solid var(--border);
      padding: 12px 24px;
      display: flex;
      gap: 8px;
      z-index: 100;
    }
    .screen-nav button {
      padding: 8px 16px;
      border: 1px solid var(--border);
      border-radius: 8px;
      background: var(--surface);
      cursor: pointer;
    }
    .screen-nav button.is-active {
      background: var(--primary);
      color: #fff;
      border-color: var(--primary);
    }
    .anno-target { position: relative; }
    .anno-dot {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 20px;
      height: 20px;
      margin-left: 6px;
      border-radius: 50%;
      background: var(--warning);
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      vertical-align: middle;
    }
    .annotation-card {
      border: 1px solid var(--border);
      border-left: 4px solid var(--warning);
      border-radius: 12px;
      padding: 12px;
      margin-bottom: 12px;
      background: #fffaf0;
    }
    .annotation-card strong { display: block; margin-bottom: 6px; }
    .annotation-card p { margin: 0; color: var(--muted); line-height: 1.6; }
  </style>
</head>
<body>
  <div class="prototype-shell">
    <aside class="side">
      <h2>${requirement}</h2>
      <p style="color:var(--muted);font-size:13px;">${brandLabel}</p>
      <nav>
        <a class="nav-link is-active" href="${filename}">${title}</a>
      </nav>
    </aside>

    <main class="main">
      <!-- 默认态 -->
      <section class="proto-screen is-active" id="screen-default" data-change="new" data-req="REQ-1">
        <div class="panel">
          <h1>${title} - 默认态</h1>
          <p><!-- 页面内容 --></p>
        </div>
      </section>

      <!-- 空态 -->
      <section class="proto-screen" id="screen-empty" data-change="new" data-req="REQ-1">
        <div class="panel">
          <h1>${title} - 空态</h1>
          <p>暂无数据</p>
        </div>
      </section>

      <!-- 异常态 -->
      <section class="proto-screen" id="screen-error" data-change="new" data-req="REQ-1">
        <div class="panel">
          <h1>${title} - 异常态</h1>
          <p>操作失败，请重试</p>
        </div>
      </section>

      <div class="screen-nav">
        <button class="is-active" onclick="protoGo('screen-default')">默认态</button>
        <button onclick="protoGo('screen-empty')">空态</button>
        <button onclick="protoGo('screen-error')">异常态</button>
      </div>
    </main>

    <aside class="annotations">
      <h2>批注</h2>
      <article class="annotation-card">
        <strong>1. 批注标题</strong>
        <p>批注内容描述</p>
      </article>
    </aside>
  </div>

  <script>
    function protoGo(screenId) {
      document.querySelectorAll('.proto-screen').forEach(s => s.classList.remove('is-active'));
      document.getElementById(screenId)?.classList.add('is-active');
      document.querySelectorAll('.screen-nav button').forEach(b => b.classList.remove('is-active'));
      event?.target?.classList.add('is-active');
    }
  </script>
</body>
</html>`;

  await writeFileSafe(filePath, html);

  // 更新 __prototype_pages.json
  await updatePrototypePages(workspaceId, requirement, filename, title);

  return {
    success: true,
    filePath,
    action: 'created',
    message: `已生成原型骨架: ${filename}`,
  };
}

async function updatePrototypePages(workspaceId: string, requirement: string, filename: string, title: string) {
  const pagesPath = getPrototypePath(workspaceId, requirement, '__prototype_pages.json');
  let pages: Array<{ kind: string; id: string; title: string; file: string; annotation: string }> = [];

  const existing = await readFileIfExists(pagesPath);
  if (existing) {
    try { pages = JSON.parse(existing); } catch { pages = []; }
  }

  const exists = pages.some(p => p.file === filename);
  if (!exists) {
    pages.push({
      kind: 'html',
      id: `html:${filename}`,
      title,
      file: filename,
      annotation: `${filename}.yml`,
    });
    await writeFileSafe(pagesPath, JSON.stringify(pages, null, 2));
  }
}
