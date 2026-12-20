export type ProviderId = 'cloudflare' | 'google' | 'alidns';

export type ActiveTab = ProviderId | 'all';

export type QueryRecordType = 'A' | 'AAAA';

export interface DnsProvider {
  id: ProviderId;
  name: string;
  host: string;
  endpoint: string;
  regionNote: string;
  docsUrl: string;
  requiresAcceptHeader: boolean;
}

export interface DnsQuestion {
  name: string;
  type: number;
}

export interface DnsRecord {
  name: string;
  type: number;
  TTL: number;
  data: string;
}

export interface DoHJsonResponse {
  Status: number;
  TC?: boolean;
  RD?: boolean;
  RA?: boolean;
  AD?: boolean;
  CD?: boolean;
  Question?: DnsQuestion[];
  Answer?: DnsRecord[];
  Authority?: DnsRecord[];
  Additional?: DnsRecord[];
  Comment?: string | string[];
  edns_client_subnet?: string;
}

export interface SingleTypeResult {
  recordType: QueryRecordType;
  loading: boolean;
  error: string | null;
  response: DoHJsonResponse | null;
  durationMs: number | null;
  fetchedAt: number | null;
}

export interface ProviderQueryState {
  domain: string;
  A: SingleTypeResult;
  AAAA: SingleTypeResult;
}

export interface LookupHistoryItem {
  domain: string;
  timestamp: number;
}
