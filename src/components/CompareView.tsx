import { AlertCircle, ArrowRight, CheckCircle2, RotateCw } from 'lucide-react';
import { CopyButton } from '@/src/components/CopyButton';
import {
  DNS_PROVIDERS,
  extractTargetRecords,
  formatDuration,
  formatTtlHuman,
  getRcodeInfo,
} from '@/src/lib/dns';
import type { ProviderId, ProviderQueryState, QueryRecordType } from '@/src/types/dns';

interface CompareViewProps {
  domain: string;
  results: Partial<Record<ProviderId, ProviderQueryState>>;
  onSelectProvider: (providerId: ProviderId) => void;
  onRefreshAll: () => void;
}

function CompareSection({
  recordType,
  results,
  onSelectProvider,
}: {
  recordType: QueryRecordType;
  results: Partial<Record<ProviderId, ProviderQueryState>>;
  onSelectProvider: (providerId: ProviderId) => void;
}) {
  const familyLabel = recordType === 'A' ? 'IPv4' : 'IPv6';
  const targetTypeCode = recordType === 'A' ? 1 : 28;

  const signatures = DNS_PROVIDERS.map((p) => {
    const res = results[p.id]?.[recordType];
    if (!res || res.loading || res.error || !res.response) return null;
    return extractTargetRecords(res, recordType).join(',');
  });

  const resolvedSignatures = signatures.filter((s): s is string => s !== null);
  const allComplete = resolvedSignatures.length === DNS_PROVIDERS.length;
  const allMatch =
    allComplete && new Set(resolvedSignatures).size <= 1;

  return (
    <section
      aria-label={`Compare ${recordType} records across providers`}
      className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-4 border-b border-slate-100 dark:border-slate-800/80">
        <div className="flex items-baseline gap-2.5 flex-wrap">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
            {recordType} Records
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {familyLabel} comparison
          </span>
        </div>

        {allComplete && (
          <div className="flex items-center gap-1.5 text-xs font-medium">
            {allMatch ? (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Consistent across all 3 providers
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400">
                <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                Responses differ between providers
              </span>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-100 dark:divide-slate-800/80">
        {DNS_PROVIDERS.map((provider) => {
          const single = results[provider.id]?.[recordType];
          const rcode = single?.response ? getRcodeInfo(single.response.Status) : null;
          const records = (single?.response?.Answer ?? []).filter(
            (r) => r.type === targetTypeCode
          );

          return (
            <div key={provider.id} className="p-5 flex flex-col gap-3 min-w-0">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onSelectProvider(provider.id)}
                    className="inline-flex items-center gap-1 text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-blue-400 transition-colors cursor-pointer"
                  >
                    {provider.name}
                    <ArrowRight className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
                  </button>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 flex-wrap">
                    <span>{provider.host}</span>
                    {single?.durationMs !== null && single?.durationMs !== undefined && !single.loading && (
                      <>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                        <span>{formatDuration(single.durationMs)}</span>
                      </>
                    )}
                  </div>
                </div>

                {rcode && !single?.loading && !single?.error && (
                  <span
                    className={`text-[11px] font-mono font-medium shrink-0 ${
                      rcode.severity === 'error'
                        ? 'text-red-700 dark:text-red-400'
                        : records.length > 0
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-amber-700 dark:text-amber-400'
                    }`}
                  >
                    {rcode.label}
                  </span>
                )}
              </div>

              <div className="flex-1 min-h-[60px]">
                {!single || single.loading ? (
                  <div className="space-y-2 py-1">
                    <div className="h-4 w-3/4 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                    <div className="h-4 w-1/2 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                  </div>
                ) : single.error ? (
                  <p className="text-xs text-red-700 dark:text-red-400 leading-relaxed">
                    {single.error}
                  </p>
                ) : records.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {rcode?.severity === 'error'
                      ? rcode.description
                      : `No ${recordType} records`}
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {records.map((rec, idx) => (
                      <li
                        key={`${rec.data}-${idx}`}
                        className="group flex items-center justify-between gap-2 text-[13px] font-mono tabular-nums"
                      >
                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-slate-900 dark:text-slate-100 break-all">
                            {rec.data}
                          </span>
                          <CopyButton
                            value={rec.data}
                            label={`Copy ${rec.data}`}
                            className="p-1 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
                          />
                        </div>
                        <span
                          className="text-[11px] text-slate-400 dark:text-slate-500 whitespace-nowrap shrink-0"
                          title={`TTL ${rec.TTL} seconds`}
                        >
                          {formatTtlHuman(rec.TTL)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function CompareView({
  domain,
  results,
  onSelectProvider,
  onRefreshAll,
}: CompareViewProps) {
  const anyLoading = DNS_PROVIDERS.some(
    (p) => results[p.id]?.A.loading || results[p.id]?.AAAA.loading
  );

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div className="text-sm text-slate-600 dark:text-slate-400 min-w-0">
          Comparing{' '}
          <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
            {domain}
          </span>{' '}
          across Cloudflare, Google, and AliDNS
        </div>
        <button
          type="button"
          onClick={onRefreshAll}
          disabled={anyLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <RotateCw
            className={`w-3.5 h-3.5 ${anyLoading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          Refresh all
        </button>
      </div>

      <CompareSection
        recordType="A"
        results={results}
        onSelectProvider={onSelectProvider}
      />
      <CompareSection
        recordType="AAAA"
        results={results}
        onSelectProvider={onSelectProvider}
      />
    </div>
  );
}
