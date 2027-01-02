import { app } from '@azure/functions';
import { DefaultAzureCredential } from '@azure/identity';
import { createApi } from './api.js';
import { TableStore } from './store.js';

const api = createApi(TableStore.fromEnv(process.env, () => new DefaultAzureCredential()));

/** Azure appends the real client address last, so earlier entries cannot be used to dodge limits. */
function clientIp(request) {
  const last = (request.headers.get('x-forwarded-for') ?? '').split(',').pop().trim();
  const v4WithPort = /^(\d+\.\d+\.\d+\.\d+):\d+$/.exec(last);
  return v4WithPort ? v4WithPort[1] : last || 'unknown';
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
        ip: clientIp(request),
        header: (name) => request.headers.get(name),
        text: async (max) =>
          Number(request.headers.get('content-length') ?? 0) > max ? null : request.text(),
      });
      if (res.bytes) return { status: res.status, body: res.bytes, headers: { ...headers, 'Content-Type': res.type } };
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
