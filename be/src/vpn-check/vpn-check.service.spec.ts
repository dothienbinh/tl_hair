import 'reflect-metadata';
import { VpnCheckService, normalizeIp } from './vpn-check.service';
import type { Actor } from '../auth/roles';

function response(body: unknown, ok = true): Response {
  return { ok, status: ok ? 200 : 500, text: async () => typeof body === 'string' ? body : JSON.stringify(body) } as Response;
}

describe('VpnCheckService', () => {
  const actor: Actor = { kind: 'bot', id: 'key-id', keyId: 'key-id', role: 'sales_lead', scopes: [], label: 'sales key' };
  let service: VpnCheckService;
  let create: jest.Mock;
  let fetchMock: jest.Mock;

  beforeEach(() => {
    create = jest.fn().mockResolvedValue({});
    service = new VpnCheckService({ create } as never);
    fetchMock = jest.fn();
    global.fetch = fetchMock;
  });

  afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

  it('returns true when the client matches the server public IP and writes a log', async () => {
    fetchMock.mockResolvedValueOnce(response({ ip: '203.0.113.10', hostname: 'office', org: 'Example', city: 'Hanoi', region: 'HN', country: 'VN' }))
      .mockResolvedValueOnce(response('2001:db8::10'));
    const result = await service.check(actor, '203.0.113.10');
    expect(result).toMatchObject({ vpn: true, client: { ip: '203.0.113.10' }, server: { ip: '203.0.113.10', hostname: 'office' } });
    expect(result.reason).toBeUndefined();
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ actorKind: 'apiKey', actorId: 'key-id', keyId: 'key-id', serverIps: ['203.0.113.10', '2001:db8::10'], vpn: true }));
  });

  it('returns mismatch for a different valid client IP', async () => {
    fetchMock.mockResolvedValueOnce(response({ ip: '203.0.113.10' })).mockResolvedValueOnce(response('2001:db8::10'))
      .mockResolvedValueOnce(response({ ip: '198.51.100.8' }));
    await expect(service.check(actor, '198.51.100.8')).resolves.toMatchObject({ vpn: false, reason: 'ip_mismatch' });
  });

  it('uses ipify fallback when ipinfo fails', async () => {
    fetchMock.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(response({ ip: '203.0.113.20' })).mockResolvedValueOnce(response('2001:db8::20'));
    await expect(service.check(actor, '203.0.113.20')).resolves.toMatchObject({ vpn: true });
    expect(fetchMock.mock.calls.map(([url]) => url).slice(0, 3)).toEqual(['https://ipinfo.io/json', 'https://api.ipify.org?format=json', 'https://api64.ipify.org']);
  });

  it('returns unavailable when all server IP providers fail', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    await expect(service.check(actor, '203.0.113.20')).resolves.toMatchObject({ vpn: false, reason: 'server_ip_unavailable', server: { ip: null } });
  });

  it('distinguishes missing and invalid client headers', async () => {
    fetchMock.mockResolvedValueOnce(response({ ip: '203.0.113.10' })).mockResolvedValueOnce(response('2001:db8::10'));
    await expect(service.check(actor)).resolves.toMatchObject({ vpn: false, reason: 'missing_client_ip', client: { ip: null } });
    fetchMock.mockResolvedValueOnce(response({ ip: '203.0.113.10' })).mockResolvedValueOnce(response('2001:db8::10'));
    await expect(service.check(actor, '203.0.113.10, 198.51.100.1')).resolves.toMatchObject({ vpn: false, reason: 'invalid_client_ip', client: { ip: null } });
  });

  it('reuses server cache for five minutes and refetches after expiry', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-12-24T00:00:00Z'));
    fetchMock.mockResolvedValue(response({ ip: '203.0.113.10' }));
    await service.check(actor, '203.0.113.10');
    await service.check(actor, '203.0.113.10');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    jest.advanceTimersByTime(5 * 60 * 1000 + 1);
    await service.check(actor, '203.0.113.10');
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it('normalizes IPv4-mapped IPv6 clients to match an IPv4 server', async () => {
    fetchMock.mockResolvedValueOnce(response({ ip: '203.0.113.10' })).mockResolvedValueOnce(response('2001:db8::10'));
    await expect(service.check(actor, '::ffff:cb00:710a')).resolves.toMatchObject({ vpn: true, client: { ip: '203.0.113.10' } });
    expect(normalizeIp('[2001:0DB8:0:0:0:0:0:1%eth0]')).toBe('2001:db8::1');
    expect(normalizeIp('0:0:0:0:0:ffff:cb00:710a')).toBe('203.0.113.10');
    expect(normalizeIp('[2001:db8::1]:443')).toBeNull();
  });

  it('returns the decision when detail lookups fail', async () => {
    fetchMock.mockResolvedValueOnce(response({ ip: '203.0.113.10' })).mockResolvedValueOnce(response('2001:db8::10'))
      .mockRejectedValueOnce(new Error('details down'));
    await expect(service.check(actor, '198.51.100.8')).resolves.toMatchObject({ vpn: false, reason: 'ip_mismatch', client: { ip: '198.51.100.8', city: null } });
  });
});
