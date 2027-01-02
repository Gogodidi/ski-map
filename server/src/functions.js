import { app } from '@azure/functions';
import { DefaultAzureCredential } from '@azure/identity';
import { clientKey, createApi } from './api.js';
import { sendersFromEnv } from './push.js';
import { TableStore } from './store.js';

const log = (message) => console.warn(message);
const api = createApi(TableStore.fromEnv(process.env, () => new DefaultAzureCredential()), {
  log,
  senders: sendersFromEnv(process.env, { clock: Date.now, log }),
});

/** Reads at most `max` bytes, also when the sender does not say how long the body is. */
async function readText(request, max) {
  if (Number(request.headers.get('content-length') ?? 0) > max) return null;
  const chunks = [];
  let size = 0;
  for await (const chunk of request.body ?? []) {
    size += chunk.length;
    if (size > max) return null;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

app.http('api', {
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  authLevel: 'anonymous',
  route: '{*path}',
  handler: async (request, context) => {
    const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    try {
      const res = await api.handle({
        method: request.method,
        path: request.params.path ?? '',
        ip: clientKey(request.headers.get('x-forwarded-for')),
        header: (name) => request.headers.get(name),
        text: (max) => readText(request, max),
      });
      if (res.bytes) return { status: res.status, body: res.bytes, headers: { ...headers, ...res.headers, 'Content-Type': res.type } };
      return { status: res.status, jsonBody: res.json, headers };
    } catch (e) {
      // Name and status only: request details could hold positions or tokens.
      context.error(`request failed: ${e?.name} ${e?.statusCode ?? ''} ${e?.code ?? ''}`);
      return { status: 500, jsonBody: { error: 'server_error' }, headers };
    }
  },
});

app.timer('cleanUp', {
  schedule: '0 17 * * * *',
  handler: () => api.cleanUp(),
});
