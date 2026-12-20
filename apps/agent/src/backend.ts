// Legacy installers can continue using Supabase until the API URL is configured.
export const apiUrl = () => process.env.KDECK_API_URL?.replace(/\/+$/, '');

export class BackendError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function agentRequest<T>(action: string, token?: string | null, body?: object): Promise<T> {
  const base = apiUrl();
  if (!base) throw new Error('Missing KDECK_API_URL');
  const catalog = action === 'packs' || action === 'plugins';
  if (!catalog && action !== 'activate' && !token) throw new BackendError('UNAUTHORIZED', 401);
  const response = await fetch(base + '/api/agent/' + action, {
    method: catalog ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: catalog ? undefined : JSON.stringify(body ?? {}),
    signal: AbortSignal.timeout(action === 'ai' ? 60000 : 15000),
  });
  const data = await response.json();
  if (!response.ok) {
    const code = data && typeof data === 'object' && 'error' in data ? data.error : null;
    throw new BackendError(typeof code === 'string' ? code : 'UNKNOWN', response.status);
  }
  return data as T;
}
