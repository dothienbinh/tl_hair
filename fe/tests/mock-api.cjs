const http = require('node:http');

const user = {
  kind: 'user',
  id: 'playwright-admin',
  email: 'admin@example.test',
  name: 'Playwright Admin',
  role: 'admin',
  mustChangePassword: false,
};

const report = {
  range: { from: '2026-01-01', to: '2026-12-31' },
  leadsByDay: [], statusCounts: [], messagesSent: 0, replies: 0,
  replyRate: null, overdueFollowUps: 0, mediaPosted: 0, importsByDay: [],
  revenue: [], averageTimeToCloseHours: null,
  crawl: { runs: 0, received: 0, added: 0, duplicates: 0, errors: 0 },
  contactQuality: { missing: 0, phoneNeedsReview: 0, scoreBands: [] },
  contactChannels: [], lostReasons: [], templatePerformance: [],
  doNotContact: 0, mediaLibraries: [],
};

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://localhost:3000');
  const path = url.pathname;
  const send = (body, status = 200, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(JSON.stringify(body));
  };

  if (req.method === 'POST' && path === '/auth/login') {
    req.resume();
    return send({ user }, 200, { 'set-cookie': 'tl_session=playwright-test; Path=/; HttpOnly; SameSite=Lax' });
  }
  if (req.method === 'GET' && path === '/auth/me') return send(user);
  if (req.method === 'POST' && path === '/auth/logout') return send({ ok: true });
  if (req.method === 'GET' && path === '/leads/counts') return send({ statuses: {}, total: 0, held: 0, replied: 0 });
  if (req.method === 'GET' && path === '/leads/follow-ups/due') return send({ today: [], overdue: [] });
  if (req.method === 'GET' && path === '/leads/first-contact-limits') {
    return send({ date: '2026-12-02', channels: [{ channel: 'instagram', used: 0, limit: 50, remaining: 50 }] });
  }
  if (req.method === 'GET' && path === '/assets') return send({ folders: [], assets: [] });
  if (req.method === 'GET' && path === '/reports') return send(report);
  if (req.method === 'GET' && path === '/api/settings') return send({});
  if (req.method === 'GET' && path === '/api/crawl-runs') return send([]);
  if (req.method === 'GET') return send([]);
  if (req.method === 'POST' || req.method === 'PATCH' || req.method === 'DELETE') return send({ ok: true });
  return send({ message: 'Not found' }, 404);
});

server.listen(3000, '0.0.0.0', () => console.log('Mock API listening on http://localhost:3000'));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close(() => process.exit(0)));
