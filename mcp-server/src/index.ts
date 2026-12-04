#!/usr/bin/env node

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createPmWorkflowServer } from './create-server.js';
import { loadSkills } from './skill-engine/loader.js';

async function main(): Promise<void> {
  await loadSkills();

  const server = createPmWorkflowServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('MCP Server startup failed:', err);
  process.exit(1);
});
