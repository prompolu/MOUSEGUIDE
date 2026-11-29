// Checks a request from the desktop app before it reaches Claude. No imports, so Node tests can load it.

export const MAX_BODY_BYTES = 25_000_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// deno-lint-ignore no-explicit-any
type Any = any;

const base64Image = (b: Any) => b?.type === 'image' && b.source?.type === 'base64' && typeof b.source.data === 'string';

function userBlockOk(b: Any): boolean {
  if (b?.type === 'text') return typeof b.text === 'string';
  if (b?.type === 'image') return base64Image(b);
  if (b?.type === 'tool_result') {
    if (typeof b.tool_use_id !== 'string') return false;
    if (typeof b.content === 'string') return true;
    return Array.isArray(b.content) && b.content.every((c: Any) => (c?.type === 'text' && typeof c.text === 'string') || base64Image(c));
  }
  return false;
}

// Returns an error code, or null when the body is fine.
export function checkBody(body: Any): string | null {
  if (!body || typeof body !== 'object') return 'bad_body';
  const { task_id, messages } = body;
  if (task_id != null && (typeof task_id !== 'string' || !UUID.test(task_id))) return 'bad_task';
  if (!Array.isArray(messages) || messages.length === 0 || messages.length > 201) return 'bad_messages';
  if (task_id == null && messages.length !== 1) return 'bad_messages'; // a new task starts from the question alone
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    // Strict user/assistant alternation: no role "system" messages from the client.
    if (m?.role !== (i % 2 === 0 ? 'user' : 'assistant') || !Array.isArray(m.content)) return 'bad_messages';
    if (m.role === 'user' && !m.content.every(userBlockOk)) return 'bad_content';
  }
  if (messages[messages.length - 1].role !== 'user') return 'bad_messages';
  return null;
}
