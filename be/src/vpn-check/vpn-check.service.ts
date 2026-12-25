import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { isIP } from 'node:net';
import type { Actor } from '../auth/roles';
import { createStartupIndexes } from '../migrations/startup-indexes';
import { VpnCheckLog } from './vpn-check.schema';

type Details = { ip?: unknown; hostname?: unknown; org?: unknown; city?: unknown; region?: unknown; country?: unknown };
type PublicIpResult = { ips: string[]; ipinfo?: Details };
type ResponseBody = { vpn: boolean; reason?: string; checkedAt: string; client: Record<string, string | null>; server: Record<string, string | null> };
const CACHE_MS = 5 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 2500;

@Injectable()
export class VpnCheckService implements OnModuleInit {
  private readonly logger = new Logger(VpnCheckService.name);
  private serverCache?: { value: PublicIpResult; expiresAt: number };
  private readonly detailCache = new Map<string, { value: Details | null; expiresAt: number }>();

  constructor(@InjectModel(VpnCheckLog.name) private readonly logs: Model<VpnCheckLog>) {}

  async onModuleInit() { await createStartupIndexes([this.logs]); }

  async check(actor: Actor, clientHeader?: string | string[]): Promise<ResponseBody> {
    const checkedAt = new Date().toISOString();
    const parsed = parseClientIp(clientHeader);
    let result: ResponseBody = {
      vpn: false,
      reason: parsed.reason ?? 'server_ip_unavailable',
      checkedAt,
      client: emptyDetails(parsed.ip),
      server: emptyDetails(null),
    };
    let serverIps: string[] = [];
    try {
      const publicIps = await this.getServerIps();
      serverIps = publicIps.ips;
      const matched = parsed.ip ? publicIps.ips.includes(parsed.ip) : false;
      const primary = matched ? parsed.ip : choosePrimary(publicIps.ips);
      result.server = await this.lookupDetails(primary, primary && publicIps.ipinfo?.ip && normalizeIp(String(publicIps.ipinfo.ip)) === primary ? publicIps.ipinfo : undefined);
      result.client = await this.lookupDetails(parsed.ip);
      if (parsed.reason) result = { ...result, vpn: false, reason: parsed.reason };
      else if (!publicIps.ips.length) result = { ...result, vpn: false, reason: 'server_ip_unavailable' };
      else if (matched) result = { ...result, vpn: true, reason: undefined };
      else result = { ...result, vpn: false, reason: 'ip_mismatch' };
    } catch (error) {
      this.logger.error('Unexpected VPN check error', error instanceof Error ? error.stack : String(error));
      result = { ...result, vpn: false, reason: 'internal_error' };
    }
    const logRecord = {
      actorKind: actor.kind === 'bot' ? 'apiKey' : 'user', actorId: actor.id, actorName: actor.label,
      ...(actor.kind === 'bot' ? { keyId: actor.keyId ?? actor.id } : {}),
      ...(actor.linkedUserId ? { linkedUserId: actor.linkedUserId } : {}),
      clientIp: parsed.ip, serverIp: result.server.ip, serverIps, vpn: result.vpn, reason: result.reason, createdAt: new Date(checkedAt),
    };
    try { await this.logs.create(logRecord); }
    catch (error) { this.logger.error('Failed to write VPN check log', error instanceof Error ? error.stack : String(error)); }
    return result;
  }

  private async getServerIps(): Promise<PublicIpResult> {
    const now = Date.now();
    if (this.serverCache && this.serverCache.expiresAt > now) return this.serverCache.value;
    const ips: string[] = [];
    let ipinfo: Details | undefined;
    try {
      const response = await this.fetchJson('https://ipinfo.io/json');
      if (response && typeof response === 'object' && typeof response.ip === 'string') {
        const ip = normalizeIp(response.ip);
        if (ip) { ips.push(ip); ipinfo = response; }
      }
    } catch { /* Try the fallback providers below. */ }
    if (!ips.length) {
      try { const ip = normalizeIp(await this.fetchIpify('https://api.ipify.org?format=json')); if (ip) ips.push(ip); } catch { /* continue */ }
    }
    try { const ip = normalizeIp(await this.fetchIpify('https://api64.ipify.org')); if (ip && !ips.includes(ip)) ips.push(ip); } catch { /* preserve known IPs */ }
    const value = { ips, ipinfo };
    if (ips.length) this.serverCache = { value, expiresAt: now + CACHE_MS };
    return value;
  }

  private async fetchIpify(url: string): Promise<string> {
    const body = await this.fetchBody(url);
    if (typeof body === 'string') return body.trim();
    if (body && typeof body === 'object' && typeof (body as { ip?: unknown }).ip === 'string') return (body as { ip: string }).ip;
    throw new Error('Invalid ipify response');
  }

  private async fetchJson(url: string): Promise<Details> {
    const body = await this.fetchBody(url);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid JSON response');
    return body as Details;
  }

  private async fetchBody(url: string): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const token = process.env.IPINFO_TOKEN;
      const target = url.startsWith('https://ipinfo.io/') && token ? `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}` : url;
      const response = await fetch(target, { signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await response.text();
      try { return JSON.parse(text) as unknown; } catch { return text; }
    } finally { clearTimeout(timer); }
  }

  private async lookupDetails(ip: string | null, known?: Details): Promise<Record<string, string | null>> {
    if (!ip) return emptyDetails(null);
    if (known && normalizeIp(String(known.ip ?? '')) === ip) return toDetails(ip, known);
    const cached = this.detailCache.get(ip);
    if (cached && cached.expiresAt > Date.now()) return toDetails(ip, cached.value ?? {});
    try {
      const detail = await this.fetchJson(`https://ipinfo.io/${encodeURIComponent(ip)}/json`);
      this.detailCache.set(ip, { value: detail, expiresAt: Date.now() + CACHE_MS });
      return toDetails(ip, detail);
    } catch {
      return emptyDetails(ip);
    }
  }
}

function parseClientIp(header: string | string[] | undefined): { ip: string | null; reason?: string } {
  if (header === undefined || header === null || header === '') return { ip: null, reason: 'missing_client_ip' };
  if (typeof header !== 'string') return { ip: null, reason: 'invalid_client_ip' };
  const ip = normalizeIp(header);
  return ip ? { ip } : { ip: null, reason: 'invalid_client_ip' };
}

export function normalizeIp(input: string): string | null {
  const value = input.trim().toLowerCase();
  if (!value || value.includes(',') || value.includes('/') || value.includes('@')) return null;
  let unwrapped = value;
  if (unwrapped.startsWith('[')) {
    if (!unwrapped.endsWith(']') || unwrapped.indexOf(']') !== unwrapped.length - 1) return null;
    unwrapped = unwrapped.slice(1, -1);
  }
  const zone = unwrapped.indexOf('%');
  if (zone >= 0) unwrapped = unwrapped.slice(0, zone);
  if (isIP(unwrapped) === 4) return unwrapped.split('.').map((part) => String(Number(part))).join('.');
  if (isIP(unwrapped) !== 6) return null;
  const dottedV4 = unwrapped.match(/:(\d+\.\d+\.\d+\.\d+)$/);
  if (dottedV4 && isIP(dottedV4[1]) === 4) {
    const octets = dottedV4[1].split('.').map(Number);
    const high = ((octets[0] << 8) | octets[1]).toString(16);
    const low = ((octets[2] << 8) | octets[3]).toString(16);
    unwrapped = `${unwrapped.slice(0, -dottedV4[1].length)}${high}:${low}`;
  }
  const expanded = expandIpv6Groups(unwrapped);
  if (expanded && expanded.slice(0, 5).every((part) => part === 0) && expanded[5] === 0xffff) {
    return `${expanded[6] >> 8}.${expanded[6] & 255}.${expanded[7] >> 8}.${expanded[7] & 255}`;
  }
  return canonicalIpv6(unwrapped);
}

function canonicalIpv6(ip: string): string {
  const groups = expandIpv6Groups(ip) ?? [];
  let bestStart = -1; let bestLength = 1;
  for (let i = 0; i < groups.length;) { if (groups[i] !== 0) { i += 1; continue; } let j = i; while (j < groups.length && groups[j] === 0) j += 1; if (j - i > bestLength) { bestStart = i; bestLength = j - i; } i = j; }
  if (bestStart < 0) return groups.map((group) => group.toString(16)).join(':');
  const before = groups.slice(0, bestStart).map((group) => group.toString(16)).join(':');
  const after = groups.slice(bestStart + bestLength).map((group) => group.toString(16)).join(':');
  return `${before}::${after}`;
}

function expandIpv6Groups(ip: string): number[] | null {
  const halves = ip.split('::');
  const left = halves[0] ? halves[0].split(':') : [];
  const right = halves.length > 1 && halves[1] ? halves[1].split(':') : [];
  const groups = halves.length === 1 ? left.map((part) => Number.parseInt(part, 16)) : [...left.map((part) => Number.parseInt(part, 16)), ...Array(8 - left.length - right.length).fill(0), ...right.map((part) => Number.parseInt(part, 16))];
  return groups.length === 8 && groups.every(Number.isFinite) ? groups : null;
}

function choosePrimary(ips: string[]): string | null { return ips.find((ip) => isIP(ip) === 4) ?? ips.find((ip) => isIP(ip) === 6) ?? null; }
function emptyDetails(ip: string | null): Record<string, string | null> { return { ip, hostname: null, org: null, city: null, region: null, country: null }; }
function toDetails(ip: string, data: Details): Record<string, string | null> {
  const val = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null;
  return { ip, hostname: val(data.hostname), org: val(data.org), city: val(data.city), region: val(data.region), country: val(data.country) };
}
