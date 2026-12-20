import { sql } from './db';
import { failure } from './auth/handlers';
import { digest, type SessionUser } from './auth/store';

export async function generate(user: SessionUser, token: string, body: Record<string, unknown>) {
  const { prompt, context = '' } = body;
  if (
    typeof prompt !== 'string' ||
    !prompt.trim() ||
    typeof context !== 'string' ||
    prompt.length + context.length > 200000
  )
    return failure('INVALID_PROMPT');
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return failure('AI_NOT_CONFIGURED', 503);
  // Reserve a credit before sending to Gemini so parallel requests cannot overspend.
  const [reserved] = user.aiPro
    ? await sql`UPDATE kdeck.subscriptions SET credits_remaining=credits_remaining-1
        WHERE id=(SELECT id FROM kdeck.subscriptions WHERE user_id=${user.sub} AND status='active'
          ORDER BY created_at DESC,id LIMIT 1)
          AND status='active' AND credits_remaining>0 RETURNING id,credits_reset_at::text AS period`
    : await sql`UPDATE kdeck.licenses SET credits_used=credits_used+1
        WHERE id=(SELECT license_id FROM kdeck.sessions WHERE digest=${digest(token)})
          AND user_id=${user.sub} AND status='active' AND credits_used<${user.creditQuota}
        RETURNING id,credits_reset_at::text AS period`;
  if (!reserved) return failure('QUOTA_EXCEEDED', 402);
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const text = context ? 'Clipboard content:\n' + context + '\n\nInstruction:\n' + prompt : prompt;
  try {
    const result = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/' +
        encodeURIComponent(model) +
        ':generateContent',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({ contents: [{ parts: [{ text }] }] }),
        signal: AbortSignal.timeout(45000),
      },
    );
    if (!result.ok) throw new Error();
    const data = await result.json();
    const output = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (typeof output !== 'string') throw new Error();
    await sql`INSERT INTO kdeck.ai_usage_log(user_id,provider,tokens_in,tokens_out)
      VALUES (${user.sub},'gemini',${data.usageMetadata?.promptTokenCount},${data.usageMetadata?.candidatesTokenCount})`.catch(
      () => console.warn('AI usage log unavailable'),
    );
    return Response.json({ text: output });
  } catch {
    if (user.aiPro) {
      await sql`UPDATE kdeck.subscriptions SET credits_remaining=credits_remaining+1 WHERE id=${reserved.id}
        AND credits_reset_at IS NOT DISTINCT FROM ${reserved.period}::timestamptz`;
    } else {
      await sql`UPDATE kdeck.licenses SET credits_used=greatest(0,credits_used-1) WHERE id=${reserved.id}
        AND credits_reset_at IS NOT DISTINCT FROM ${reserved.period}::timestamptz`;
    }
    return failure('AI_PROVIDER_ERROR', 502);
  }
}
