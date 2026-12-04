import { AsyncLocalStorage } from 'node:async_hooks';

export interface McpRequestContext {
  apiKey?: string;
}

export const mcpRequestContext = new AsyncLocalStorage<McpRequestContext>();

export function runWithApiKey<T>(apiKey: string, fn: () => T): T {
  return mcpRequestContext.run({ apiKey }, fn);
}

export function getApiKeyFromRequestContext(): string {
  const fromCtx = mcpRequestContext.getStore()?.apiKey;
  return fromCtx ? String(fromCtx).trim() : '';
}
