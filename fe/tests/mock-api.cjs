const http = require('node:http');

let user = {
  kind: 'user',
  id: 'playwright-admin',
  email: 'admin@example.test',
  name: 'Playwright Admin',
  role: 'admin',
  mustChangePassword: false,
};

const report = {
  range: { from: '2026-01-01', to: '2026-12-31' },
  leadsByDay: [], statusCounts: ['new', 'contacted', 'replied', 'interested', 'won', 'lost'].map((status) => ({ status, count: 1 })), messagesSent: 0, replies: 5,
  replyRate: null, replyRateDefinition: 'replyRate internal definition text', repliedLeads: 2, scoreDistributionInRange: [{ range: '0-39', count: 0 }, { range: '40-69', count: 0 }, { range: '70-100', count: 0 }], mediaPosted: 0, importsByDay: [],
  revenue: [], averageTimeToCloseHours: null,
  crawl: { runs: 0, received: 0, added: 0, duplicates: 0, errors: 0 },
  contactQuality: { missing: 0, phoneNeedsReview: 0, scoreBands: [] },
  contactChannels: [], lostReasons: [], templatePerformance: [],
  doNotContact: 0, mediaLibraries: [],
};
const lead = {
  _id: 'lead-playwright', businessName: 'Salon Exemple', country: 'US', city: 'New York',
  type: 'hair salon', status: 'new', canClaim: true, inQueue: true, score: 72, potentialScore: 72,
  createdAt: new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString(),
  instagramUrl: 'https://www.instagram.com/salon.exemple/profile/?utm_source=test',
  website: 'https://www.example-salon.com/about?ref=playwright',
  lastUpdatedBy: { actorType: 'user', actorId: 'playwright-admin', actorLabel: 'Playwright Admin', at: '2026-12-01T10:00:00.000Z' },
};
const duplicateLeads = [
  { ...lead, _id: 'lead-hidden-duplicate', businessName: 'Salon Trùng Đã Gắn Nhãn với Tên Thương Mại Rất Dài', city: 'San Fernando Valley, Los Angeles Metropolitan Area', country: 'United States of America', createdAt: new Date(Date.now() - 120 * 24 * 60 * 60 * 1000).toISOString(), hiddenAsDuplicate: true, duplicateOf: lead._id },
  { ...lead, _id: 'lead-suspected-duplicate', businessName: 'Salon Nghi Trùng', suspectedDuplicate: true, suspectedDuplicateOf: lead._id },
];
const extraLeads = [
  { ...lead, _id: 'lead-playwright-2', businessName: 'Salon Riverside', status: 'contacted', canClaim: false, inQueue: false },
  { ...lead, _id: 'lead-playwright-3', businessName: 'Salon Midtown', status: 'replied', canClaim: false, inQueue: false },
  { ...lead, _id: 'lead-playwright-4', businessName: 'Salon Brooklyn', status: 'new' },
];
const leadRows = [lead, ...extraLeads, ...duplicateLeads];
const template = { _id: 'template-1', name: 'Mẫu chào salon', channel: 'instagram', body: 'Xin chào Salon Exemple!', active: true, usageCount: 1, replyCount: 0 };
const message = { _id: 'message-1', direction: 'outbound', channel: 'instagram', body: 'Xin chào, tôi muốn giới thiệu sản phẩm tóc.', occurredAt: '2026-12-01T10:00:00.000Z', actorType: 'sales_bot', actorLabel: 'Bot sales' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://localhost:3000');
  const path = url.pathname;
  const send = (body, status = 200, headers = {}) => {
    res.writeHead(status, { 'content-type': 'application/json', ...headers });
    res.end(JSON.stringify(body));
  };

  if (req.method === 'POST' && path === '/auth/login') {
    let raw = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      const email = JSON.parse(raw || '{}').email;
      const sales = email === 'sales@example.test';
      user = {
        ...user,
        id: sales ? 'playwright-sales' : 'playwright-admin',
        email: sales ? 'sales@example.test' : 'admin@example.test',
        name: sales ? 'Playwright Sales' : 'Playwright Admin',
        role: sales ? 'sales_lead' : 'admin',
      };
      send({ user }, 200, { 'set-cookie': 'tl_session=playwright-test; Path=/; HttpOnly; SameSite=Lax' });
    });
    return;
  }
  if (req.method === 'GET' && path === '/auth/me') return send(user);
  if (req.method === 'POST' && path === '/auth/logout') return send({ ok: true });
  if (req.method === 'GET' && path === '/leads/counts') return send({ statuses: {}, total: 0, held: 0, replied: 0 });
  if (req.method === 'GET' && path === '/leads/first-contact-limits') {
    return send({ date: '2026-12-02', channels: [{ channel: 'instagram', used: 0, limit: 50, remaining: 50 }] });
  }
  if (req.method === 'GET' && path === '/leads/lead-playwright/messages') return send([message]);
  if (req.method === 'GET' && path === '/leads/lead-playwright/score-history') return send([{ oldScore: 55, newScore: 72, at: '2026-12-01T09:00:00.000Z', actorType: 'admin', actorLabel: 'Admin' }]);
  if (req.method === 'GET' && path === '/leads/lead-playwright/status-history') return send([]);
  if (req.method === 'GET' && path === '/leads/lead-playwright/orders') return send([]);
  if (req.method === 'GET' && path === '/leads/lead-playwright') return send(lead);
  if (req.method === 'GET' && path === '/leads' && url.searchParams.has('limit')) {
    const mode = url.searchParams.get('duplicates') || (url.searchParams.get('duplicate') === '1' ? 'only' : url.searchParams.get('includeDuplicates') === 'true' ? 'include' : 'hide');
    const notMessaged = url.searchParams.get('notMessaged') === 'true';
    let rows = leadRows;
    const status = url.searchParams.get('status');
    if (status) rows = rows.filter((item) => item.status === status);
    if (mode === 'only') rows = rows.filter((item) => item.hiddenAsDuplicate || item.suspectedDuplicate);
    else if (mode === 'hide') rows = rows.filter((item) => (!item.hiddenAsDuplicate && !item.suspectedDuplicate) || item.ownerId === user.id || item.holdBy === user.id);
    if (notMessaged && !url.searchParams.has('includeDoNotContact')) rows = rows.filter((item) => item.status === 'new' && !item.doNotContact);
    return send(rows);
  }
  if (req.method === 'GET' && path === '/api/message-templates') return send([template]);
  if (req.method === 'GET' && path === '/users') return send([{ _id: 'playwright-admin', name: 'Playwright Admin', email: 'admin@example.test', role: 'admin', active: true }]);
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
