// Checks a request from the desktop app before it reaches Claude. No imports, so Node tests can load it.

export const MAX_BODY_BYTES = 25_000_000;
const MAX_IMAGES = 60;          // a 40-step task needs about 45
const MAX_TEXT = 200_000;       // characters of text across the whole conversation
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

// Reads the request body but gives up past `max` bytes, even when the client sends no Content-Length.
export async function readCapped(req: Request, max: number): Promise<string | null> {
  const reader = req.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  return new Blob(chunks as BlobPart[]).text();
}

// Counts images and text characters anywhere in the conversation.
function measure(v: Any, acc = { images: 0, text: 0 }) {
  if (Array.isArray(v)) v.forEach((x) => measure(x, acc));
  else if (v && typeof v === 'object') {
    if (v.type === 'image') acc.images++;
    if (typeof v.text === 'string') acc.text += v.text.length;
    if (Array.isArray(v.content) || typeof v.content === 'object') measure(v.content, acc);
    else if (typeof v.content === 'string') acc.text += v.content.length;
  }
  return acc;
}

// A second look at a step's target ("locate"): which task, what to find, and one JPEG crop of the screen.
export function checkLocate(body: Any): string | null {
  if (typeof body.task_id !== 'string' || !UUID.test(body.task_id)) return 'bad_task';
  if (typeof body.target !== 'string' || !body.target.trim() || body.target.length > 500) return 'bad_body';
  if (typeof body.goal !== 'string' || body.goal.length > 2000) return 'bad_body';
  if (typeof body.image !== 'string' || !body.image || body.image.length > 4_000_000 || body.image.length % 4 || !/^[A-Za-z0-9+/]+=*$/.test(body.image)) return 'bad_body';
  return null;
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
    if (m.role === 'user' && (m.content.length === 0 || !m.content.every(userBlockOk))) return 'bad_content';
  }
  if (messages[messages.length - 1].role !== 'user') return 'bad_messages';
  // What the user's system says is on screen: names and places in the screenshot. Older apps don't send it.
  if (body.targets !== undefined && !(Array.isArray(body.targets) && body.targets.length <= 100 && body.targets.every((t: Any) =>
    typeof t?.name === 'string' && t.name && t.name.length <= 80 && !/[\r\n]/.test(t.name) && Number.isFinite(t.x) && Number.isFinite(t.y)))) return 'bad_content';
  const { images, text } = measure(messages);
  if (images > MAX_IMAGES || text > MAX_TEXT) return 'too_large';
  return null;
}
