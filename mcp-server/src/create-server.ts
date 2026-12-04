import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

import { ensureTenant, fetchProductLines, getTenant, getTenantContextForTool } from './utils/tenant.js';
import { listWorkspaces } from './tools/list-workspaces.js';
import { listRequirements } from './tools/list-requirements.js';
import { readRequirementFile, listPrototypeFiles } from './tools/read-requirement.js';
import { readReferenceFile } from './tools/read-reference-file.js';
import { getPrdStructureInfo } from './tools/get-prd-structure.js';
import { validateRequirementTool } from './tools/validate-requirement.js';
import { writeRequirementFile, createRequirementWithSkeleton } from './tools/write-requirement.js';
import { scaffoldPrototype } from './tools/scaffold-prototype.js';
import { scaffoldAnnotation } from './tools/scaffold-annotation.js';

export const PM_WORKFLOW_MCP_VERSION = '1.2.0';

const workspaceIdSchema = z
  .string()
  .describe('租户 short_id（须与 resolve_tenant_context 返回的 shortId 一致）');

function toolError(e: unknown) {
  return {
    content: [{ type: 'text' as const, text: `错误: ${e instanceof Error ? e.message : String(e)}` }],
    isError: true as const,
  };
}

/** 注册全部工具，供 stdio / HTTP 等任意传输复用 */
export function createPmWorkflowServer(): McpServer {
  const server = new McpServer(
    {
      name: 'pm-workflow',
      version: PM_WORKFLOW_MCP_VERSION,
    },
    {
      instructions:
        '产品经理工作流 MCP：读写 prd/ 与 reference/ 知识库，按内置规则辅助 PRD/原型。' +
        '须先调用 resolve_tenant_context。' +
        'HTTP 模式请在每个请求的 Header 携带 X-PM-Api-Key（或 Authorization: Bearer <key>）。' +
        'stdio 模式在环境变量 PM_WORKFLOW_API_KEY 中配置 Key。',
    }
  );

  server.tool(
    'resolve_tenant_context',
    '解析当前 MCP API Key 绑定的租户：shortId、prd/reference 根路径、知识库列表、全局基线路径（阶段零必调）',
    {},
    async () => {
      try {
        await ensureTenant();
        return { content: [{ type: 'text', text: JSON.stringify(getTenantContextForTool(), null, 2) }] };
      } catch (e) {
        return toolError(e);
      }
    }
  );

  server.tool(
    'list_knowledge_bases',
    '列出当前租户下的知识库（仅本用户 reference/{shortId}/ 下）',
    {},
    async () => {
      try {
        await ensureTenant();
        const tenant = getTenant();
        return {
          content: [{
            type: 'text',
            text: JSON.stringify(
              {
                shortId: tenant.shortId,
                defaultKnowledgeBase: tenant.defaultKnowledgeBase,
                knowledgeBases: tenant.knowledgeBases,
              },
              null,
              2
            ),
          }],
        };
      } catch (e) {
        return toolError(e);
      }
    }
  );

  server.tool(
    'get_product_lines',
    '列出当前租户登记的产品线（id / name / code）；阶段零 0.2 用产品线名匹配本租户知识库的 product_line_ids 时必调',
    {},
    async () => {
      try {
        await ensureTenant();
        const data = await fetchProductLines();
        return {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
        };
      } catch (e) {
        return toolError(e);
      }
    }
  );

  server.tool(
    'list_workspaces',
    '列出当前租户 prd/{short_id}/ 工作区及需求列表',
    {},
    async () => {
      try {
        await ensureTenant();
        return {
          content: [{ type: 'text', text: JSON.stringify(await listWorkspaces(), null, 2) }],
        };
      } catch (e) {
        return toolError(e);
      }
    }
  );

  server.tool(
    'list_requirements',
    '列出指定租户 short_id 工作区下的所有需求及文件完整度',
    { workspaceId: workspaceIdSchema },
    async ({ workspaceId }) => {
      try {
        await ensureTenant();
        return {
          content: [{ type: 'text', text: JSON.stringify(await listRequirements(workspaceId), null, 2) }],
        };
      } catch (e) {
        return toolError(e);
      }
    }
  );

  server.tool(
    'read_requirement_file',
    '读取需求目录下的指定文件内容（支持 .md/.html/.yml/.json）',
    {
      workspaceId: workspaceIdSchema,
      requirement: z.string().describe('需求标题（目录名）'),
      filename: z.string().describe('文件名'),
    },
    async ({ workspaceId, requirement, filename }) => {
      try {
        await ensureTenant();
        const result = await readRequirementFile(workspaceId, requirement, filename);
        if (!result.success) {
          return { content: [{ type: 'text', text: `错误: ${result.error}` }], isError: true };
        }
        return { content: [{ type: 'text', text: result.content! }] };
      } catch (e) {
        return toolError(e);
      }
    }
  );

  server.tool(
    'read_reference_file',
    '读取当前租户知识库下的参考文件（源码、全局基线等）',
    {
      knowledgeBaseName: z.string().optional().describe('知识库名称，默认「项目参考库」'),
      relativePath: z.string().describe('相对知识库根的路径'),
    },
    async ({ knowledgeBaseName, relativePath }) => {
      try {
        await ensureTenant();
        const result = await readReferenceFile(knowledgeBaseName, relativePath);
        if (!result.success) {
          return { content: [{ type: 'text', text: `错误: ${result.error}` }], isError: true };
        }
        return { content: [{ type: 'text', text: result.content! }] };
      } catch (e) {
        return toolError(e);
      }
    }
  );

  server.tool(
    'list_prototype_files',
    '列出需求下原型示例目录的所有文件',
    {
      workspaceId: workspaceIdSchema,
      requirement: z.string().describe('需求标题（目录名）'),
    },
    async ({ workspaceId, requirement }) => {
      try {
        await ensureTenant();
        return {
          content: [{ type: 'text', text: JSON.stringify(await listPrototypeFiles(workspaceId, requirement), null, 2) }],
        };
      } catch (e) {
        return toolError(e);
      }
    }
  );

  server.tool(
    'get_prd_structure',
    '获取PRD结构要求：必填章节、文件列表、验证规则（按A/B/C档）',
    {
      type: z.enum(['A', 'B', 'C']).describe('需求档别'),
    },
    async ({ type }) => {
      return { content: [{ type: 'text', text: JSON.stringify(getPrdStructureInfo(type), null, 2) }] };
    }
  );

  server.tool(
    'validate_requirement',
    '校验需求产物完整性，返回自检报告',
    {
      workspaceId: workspaceIdSchema,
      requirement: z.string().describe('需求标题（目录名）'),
    },
    async ({ workspaceId, requirement }) => {
      try {
        await ensureTenant();
        return {
          content: [{ type: 'text', text: JSON.stringify(await validateRequirementTool(workspaceId, requirement), null, 2) }],
        };
      } catch (e) {
        return toolError(e);
      }
    }
  );

  server.tool(
    'write_requirement_file',
    '创建或更新需求文件（带结构校验）',
    {
      workspaceId: workspaceIdSchema,
      requirement: z.string().describe('需求标题（目录名）'),
      filename: z.string().describe('文件名'),
      content: z.string().describe('文件内容'),
    },
    async ({ workspaceId, requirement, filename, content }) => {
      try {
        await ensureTenant();
        const result = await writeRequirementFile(workspaceId, requirement, filename, content);
        if (!result.success) {
          return { content: [{ type: 'text', text: `错误: ${result.warnings.join('; ')}` }], isError: true };
        }
        let msg = `${result.action === 'created' ? '已创建' : '已更新'}: ${result.filePath}`;
        if (result.warnings.length > 0) msg += `\n⚠️ 警告: ${result.warnings.join('; ')}`;
        return { content: [{ type: 'text', text: msg }] };
      } catch (e) {
        return toolError(e);
      }
    }
  );

  server.tool(
    'create_requirement',
    '创建新需求目录并生成全套骨架文件',
    {
      workspaceId: workspaceIdSchema,
      requirementTitle: z.string().describe('需求标题（将作为目录名）'),
      type: z.enum(['A', 'B', 'C']).describe('需求档别'),
      background: z.string().describe('需求背景内容'),
    },
    async ({ workspaceId, requirementTitle, type, background }) => {
      try {
        await ensureTenant();
        const results = await createRequirementWithSkeleton(workspaceId, requirementTitle, type, background);
        const summary = results.map((r) => `${r.action}: ${r.filePath}`).join('\n');
        return { content: [{ type: 'text', text: `已创建需求目录及骨架文件:\n${summary}` }] };
      } catch (e) {
        return toolError(e);
      }
    }
  );

  server.tool(
    'scaffold_prototype',
    '生成HTML原型骨架文件',
    {
      workspaceId: workspaceIdSchema,
      requirement: z.string().describe('需求标题（目录名）'),
      pageName: z.string().describe('页面名称'),
      brand: z.string().optional().describe('品牌名称'),
    },
    async ({ workspaceId, requirement, pageName, brand }) => {
      try {
        await ensureTenant();
        const result = await scaffoldPrototype(workspaceId, requirement, pageName, brand);
        if (!result.success) {
          return { content: [{ type: 'text', text: result.message }], isError: true };
        }
        return { content: [{ type: 'text', text: result.message }] };
      } catch (e) {
        return toolError(e);
      }
    }
  );

  server.tool(
    'scaffold_annotation',
    '生成YML批注骨架文件',
    {
      workspaceId: workspaceIdSchema,
      requirement: z.string().describe('需求标题（目录名）'),
      pageName: z.string().describe('页面名称'),
    },
    async ({ workspaceId, requirement, pageName }) => {
      try {
        await ensureTenant();
        const result = await scaffoldAnnotation(workspaceId, requirement, pageName);
        if (!result.success) {
          return { content: [{ type: 'text', text: result.message }], isError: true };
        }
        return { content: [{ type: 'text', text: result.message }] };
      } catch (e) {
        return toolError(e);
      }
    }
  );

  return server;
}
