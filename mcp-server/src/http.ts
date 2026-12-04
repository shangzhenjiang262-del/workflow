#!/usr/bin/env node

import type { Request, Response } from 'express';
import { createMcpExpressApp } from '@modelcontextprotocol/sdk/server/express.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';

import { createPmWorkflowServer, PM_WORKFLOW_MCP_VERSION } from './create-server.js';
import { loadSkills } from './skill-engine/loader.js';
import { runWithApiKey } from './utils/request-context.js';
import { resetTenantCache } from './utils/tenant.js';

const MCP_HOST = String(process.env.PM_MCP_HOST || '0.0.0.0').trim();
const MCP_PORT = Number(process.env.PM_MCP_PORT) || 3770;

function extractApiKey(req: Request): string {
  const header = req.headers['x-pm-api-key'];
  if (typeof header === 'string' && header.trim()) return header.trim();

  const auth = req.headers.authorization;
  if (typeof auth === 'string' && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }

  return String(process.env.PM_WORKFLOW_API_KEY || '').trim();
}

async function handleMcpPost(req: Request, res: Response): Promise<void> {
  const apiKey = extractApiKey(req);
  if (!apiKey) {
    res.status(401).json({
      jsonrpc: '2.0',
      error: { code: -32001, message: '缺少 X-PM-Api-Key 或 Authorization: Bearer' },
      id: null,
    });
    return;
  }

  await runWithApiKey(apiKey, async () => {
    resetTenantCache();
    const server = createPmWorkflowServer();
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
      res.on('close', () => {
        transport.close();
        server.close();
      });
    } catch (error) {
      console.error('[pm-workflow-mcp http]', error);
      if (!res.headersSent) {
        res.status(500).json({
          jsonrpc: '2.0',
          error: { code: -32603, message: 'Internal server error' },
          id: null,
        });
      }
    }
  });
}

async function main(): Promise<void> {
  await loadSkills();

  const app = createMcpExpressApp({ host: MCP_HOST });

  app.get('/health', (_req, res) => {
    res.json({
      ok: true,
      name: 'pm-workflow',
      version: PM_WORKFLOW_MCP_VERSION,
      transport: 'streamable-http',
      mcpEndpoint: '/mcp',
    });
  });

  app.post('/mcp', (req, res) => {
    void handleMcpPost(req, res);
  });

  app.get('/mcp', (_req, res) => {
    res.status(405).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: '请使用 POST /mcp（Streamable HTTP）' },
      id: null,
    });
  });

  app.listen(MCP_PORT, MCP_HOST, () => {
    console.error(`[pm-workflow-mcp] Streamable HTTP 已启动 http://${MCP_HOST}:${MCP_PORT}/mcp`);
    console.error(`[pm-workflow-mcp] 健康检查 GET http://127.0.0.1:${MCP_PORT}/health`);
    console.error(`[pm-workflow-mcp] 请求头须带 X-PM-Api-Key；PM_API_BASE=${process.env.PM_API_BASE || 'http://127.0.0.1:3765'}`);
  });
}

main().catch((err) => {
  console.error('MCP HTTP Server startup failed:', err);
  process.exit(1);
});
