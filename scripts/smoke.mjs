// Boot the real server on an ephemeral port and exercise the golden path.
import { createApp } from '../src/server.mjs';

const { server } = createApp({ dataFile: null, secret: 'smoke-secret' });
await new Promise((resolve) => server.listen(0, resolve));
const base = `http://127.0.0.1:${server.address().port}`;

async function expectOk(path, options = {}) {
  const res = await fetch(`${base}${path}`, options);
  if (!res.ok) throw new Error(`${options.method || 'GET'} ${path} -> ${res.status}`);
  return res;
}

try {
  const health = await (await expectOk('/api/health')).json();
  if (!health.ok) throw new Error('health check failed');
  const { events } = await (await expectOk('/api/events?upcoming=1')).json();
  if (!events.length) throw new Error('no seeded events');
  const home = await (await expectOk('/')).text();
  if (!home.includes('AssembleOS')) throw new Error('UI shell missing');
  const login = await (await expectOk('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'maya@example.org', password: 'organizer-demo' }),
  })).json();
  if (!login.token) throw new Error('login failed');
  console.log(`smoke OK: health, ${events.length} events, UI shell, login`);
} finally {
  server.close();
}
