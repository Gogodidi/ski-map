// Runs the same API on plain Node for local tests: needs Azurite (`npx azurite-table --inMemoryPersistence`).
import { createServer } from 'node:http';
import { TableClient } from '@azure/data-tables';
import { createApi } from './src/api.js';
import { TableStore } from './src/store.js';

const connection = (port = 10002) =>
  process.env.TEAM_TABLE_CONNECTION ||
  `DefaultEndpointsProtocol=http;AccountName=devstoreaccount1;AccountKey=Eby8vdM02xNOcqFlqUwJPLlmEtlCDXJ1OUzFT50uSRZ6IFsuFq2UVErCz4I6tq/K1SZFPTOtr/KBHBeksoGMGw==;TableEndpoint=http://127.0.0.1:${port}/devstoreaccount1;`;

export async function startDevServer(port = 0, options = {}) {
  const table = options.table || 'teams';
  const client = TableClient.fromConnectionString(connection(options.tablePort), table, { allowInsecureConnection: true });
  await client.createTable();
  const store = new TableStore(client);
  const api = createApi(store, options);
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const out = await api.handle({
      method: req.method,
      path: new URL(req.url, 'http://x').pathname.replace(/^\/api\//, ''),
      ip: req.socket.remoteAddress,
      header: (name) => req.headers[name] ?? null,
      text: async () => Buffer.concat(chunks).toString('utf8'),
    }).catch((e) => {
      console.error(e);
      return { status: 500, json: { error: 'server_error' } };
    });
    res.writeHead(out.status, { ...out.headers, 'Content-Type': out.type || 'application/json' });
    res.end(out.bytes ?? (out.json ? JSON.stringify(out.json) : undefined));
  });
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve));
  return { server, api, store, url: `http://127.0.0.1:${server.address().port}/api` };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { url } = await startDevServer(Number(process.env.PORT || 7071));
  console.log(`Team API on ${url}, family page on ${url}/family`);
}
