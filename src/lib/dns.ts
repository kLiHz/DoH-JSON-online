import type {
  DnsProvider,
  DoHJsonResponse,
  ProviderId,
  QueryRecordType,
  SingleTypeResult,
} from '@/src/types/dns';

export const DNS_PROVIDERS: DnsProvider[] = [
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    host: 'cloudflare-dns.com',
    endpoint: 'https://cloudflare-dns.com/dns-query',
    regionNote: 'Global Anycast',
    docsUrl: 'https://developers.cloudflare.com/1.1.1.1/encryption/dns-over-https/make-api-requests/dns-json/',
    requiresAcceptHeader: true,
  },
  {
    id: 'google',
    name: 'Google',
    host: 'dns.google',
    endpoint: 'https://dns.google/resolve',
    regionNote: 'Global Anycast',
    docsUrl: 'https://developers.google.com/speed/public-dns/docs/doh/json',
    requiresAcceptHeader: false,
  },
  {
    id: 'alidns',
    name: 'AliDNS',
    host: 'dns.alidns.com',
    endpoint: 'https://dns.alidns.com/resolve',
    regionNote: 'China & Global',
    docsUrl: 'https://www.alibabacloud.com/help/en/dns/json-api-for-doh',
    requiresAcceptHeader: false,
  },
];

export const PROVIDER_BY_ID: Record<ProviderId, DnsProvider> = {
  cloudflare: DNS_PROVIDERS[0],
  google: DNS_PROVIDERS[1],
  alidns: DNS_PROVIDERS[2],
};

export const EXAMPLE_DOMAINS = [
  'cloudflare.com',
  'google.com',
  'github.com',
  'wikipedia.org',
];

export const RECORD_TYPE_NAME: Record<number, string> = {
  1: 'A',
  2: 'NS',
  5: 'CNAME',
  6: 'SOA',
  12: 'PTR',
  15: 'MX',
  16: 'TXT',
  28: 'AAAA',
  33: 'SRV',
  64: 'SVCB',
  65: 'HTTPS',
  257: 'CAA',
};

export const RCODE_INFO: Record<number, { label: string; description: string; severity: 'ok' | 'warn' | 'error' }> = {
  0: { label: 'NOERROR', description: 'Query completed successfully', severity: 'ok' },
  1: { label: 'FORMERR', description: 'Resolver could not parse the query format', severity: 'error' },
  2: { label: 'SERVFAIL', description: 'Server failed to complete the lookup', severity: 'error' },
  3: { label: 'NXDOMAIN', description: 'Domain name does not exist', severity: 'error' },
  4: { label: 'NOTIMP', description: 'Query type not implemented by resolver', severity: 'error' },
  5: { label: 'REFUSED', description: 'Resolver refused the query', severity: 'error' },
};

export function getRecordTypeLabel(typeCode: number): string {
  return RECORD_TYPE_NAME[typeCode] ?? `TYPE${typeCode}`;
}

export function getRcodeInfo(status: number | undefined) {
  if (status === undefined) {
    return { label: 'UNKNOWN', description: 'No status returned', severity: 'warn' as const };
  }
  return (
    RCODE_INFO[status] ?? {
      label: `RCODE ${status}`,
      description: `DNS returned response code ${status}`,
      severity: 'warn' as const,
    }
  );
}

/**
 * Strips protocol, credentials, path, query string, hash, and port from user input
 * so users can paste full URLs directly into the lookup bar.
 */
export function normalizeDomain(rawInput: string): string {
  let value = rawInput.trim();
  if (!value) return '';

  // Remove scheme if present
  value = value.replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '');
  // Remove userinfo if present
  value = value.replace(/^[^@/]*@/, '');
  // Cut off path, query, or hash
  value = value.split(/[/?#]/)[0] ?? '';
  // Remove port (handle non-IPv6 inputs safely)
  if (!value.startsWith('[')) {
    value = value.replace(/:\d+$/, '');
  }
  // Remove trailing dots and lowercase
  value = value.replace(/\.+$/, '').toLowerCase();

  return value;
}

export function isValidDomain(domain: string): boolean {
  if (!domain || domain.length > 253) return false;
  // Allow localhost as a special case if someone tests it
  if (domain === 'localhost') return true;
  // Reject bare whitespace or invalid characters
  if (/\s/.test(domain)) return false;
  const labels = domain.split('.');
  if (labels.length < 2) return false;
  return labels.every(
    (label) =>
      label.length >= 1 &&
      label.length <= 63 &&
      /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)
  );
}

export function formatDuration(ms: number | null): string {
  if (ms === null || Number.isNaN(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function formatTtlHuman(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0) parts.push(`${mins}m`);
  if (secs > 0 && parts.length < 2) parts.push(`${secs}s`);
  return parts.slice(0, 2).join(' ');
}

export function stripTrailingDot(name: string): string {
  return name.endsWith('.') ? name.slice(0, -1) : name;
}

export function createIdleResult(recordType: QueryRecordType): SingleTypeResult {
  return {
    recordType,
    loading: false,
    error: null,
    response: null,
    durationMs: null,
    fetchedAt: null,
  };
}

export function createLoadingResult(recordType: QueryRecordType): SingleTypeResult {
  return {
    recordType,
    loading: true,
    error: null,
    response: null,
    durationMs: null,
    fetchedAt: null,
  };
}

export async function queryDoHRecord(
  providerId: ProviderId,
  domain: string,
  recordType: QueryRecordType,
  signal?: AbortSignal
): Promise<SingleTypeResult> {
  const provider = PROVIDER_BY_ID[providerId];
  const url = `${provider.endpoint}?name=${encodeURIComponent(domain)}&type=${encodeURIComponent(recordType)}`;
  const start = performance.now();

  try {
    const headers: HeadersInit = provider.requiresAcceptHeader
      ? { Accept: 'application/dns-json' }
      : { Accept: 'application/json, application/dns-json' };

    const res = await fetch(url, {
      method: 'GET',
      headers,
      signal,
      referrerPolicy: 'no-referrer',
      cache: 'no-store',
    });

    const elapsed = performance.now() - start;

    if (!res.ok) {
      return {
        recordType,
        loading: false,
        error: `HTTP ${res.status} ${res.statusText || 'Error'} from ${provider.host}`,
        response: null,
        durationMs: elapsed,
        fetchedAt: Date.now(),
      };
    }

    const data = (await res.json()) as DoHJsonResponse;

    return {
      recordType,
      loading: false,
      error: null,
      response: data,
      durationMs: elapsed,
      fetchedAt: Date.now(),
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    const elapsed = performance.now() - start;
    const message =
      err instanceof TypeError
        ? `Network or CORS error reaching ${provider.host}. Check your connection or ad-blocker.`
        : err instanceof Error
          ? err.message
          : 'Unexpected lookup failure';

    return {
      recordType,
      loading: false,
      error: message,
      response: null,
      durationMs: elapsed,
      fetchedAt: Date.now(),
    };
  }
}

export function extractTargetRecords(
  result: SingleTypeResult | undefined,
  recordType: QueryRecordType
): string[] {
  const typeCode = recordType === 'A' ? 1 : 28;
  const answers = result?.response?.Answer ?? [];
  return answers
    .filter((rec) => rec.type === typeCode)
    .map((rec) => rec.data)
    .sort();
}
