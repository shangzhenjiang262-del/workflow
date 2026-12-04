import { getApiKeyFromRequestContext } from './request-context.js';

function pmApiBase(): string {
  return String(process.env.PM_API_BASE || 'http://127.0.0.1:3765').replace(/\/$/, '');
}

function pmApiHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  const key =
    getApiKeyFromRequestContext() ||
    String(process.env.PM_WORKFLOW_API_KEY || process.env.PM_API_KEY || '').trim();
  if (key) headers['X-PM-Api-Key'] = key;
  return headers;
}

export async function findDocumentIdByRequirementTitle(
  requirementTitle: string
): Promise<string | null> {
  const title = String(requirementTitle || '').trim();
  if (!title) return null;
  const res = await fetch(`${pmApiBase()}/api/workspace`, { headers: pmApiHeaders() });
  if (!res.ok) return null;
  const ws = (await res.json()) as { documents?: Array<{ id?: string; title?: string }> };
  const docs = Array.isArray(ws.documents) ? ws.documents : [];
  for (const d of docs) {
    if (String(d.title || '').trim() === title) return String(d.id || '').trim() || null;
  }
  return null;
}

export async function putRequirementDocViaServer(
  documentId: string,
  content: string
): Promise<{ ok?: boolean; path?: string; changeSummary?: string }> {
  const res = await fetch(`${pmApiBase()}/api/prd/requirement-doc`, {
    method: 'PUT',
    headers: pmApiHeaders(),
    body: JSON.stringify({ documentId, content }),
  });
  const text = await res.text();
  let body: { ok?: boolean; path?: string; changeSummary?: string; error?: string } = {};
  try {
    body = JSON.parse(text) as typeof body;
  } catch {
    body = {};
  }
  if (!res.ok) {
    throw new Error(body.error || text || `HTTP ${res.status}`);
  }
  return body;
}
