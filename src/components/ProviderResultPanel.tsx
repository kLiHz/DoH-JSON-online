import { ChevronDown, ChevronUp, ExternalLink, RotateCw, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { CopyButton } from '@/src/components/CopyButton';
import { RecordTable } from '@/src/components/RecordTable';
import { PROVIDER_BY_ID } from '@/src/lib/dns';
import type { ProviderId, ProviderQueryState } from '@/src/types/dns';

interface ProviderResultPanelProps {
  providerId: ProviderId;
  state: ProviderQueryState;
  onRefresh: (providerId: ProviderId) => void;
}

export function ProviderResultPanel({
  providerId,
  state,
  onRefresh,
}: ProviderResultPanelProps) {
  const provider = PROVIDER_BY_ID[providerId];
  const [showRaw, setShowRaw] = useState(false);

  const isLoading = state.A.loading || state.AAAA.loading;

  const dnssecValidated =
    state.A.response?.AD === true || state.AAAA.response?.AD === true;

  const rawPayload = JSON.stringify(
    {
      provider: provider.name,
      endpoint: provider.endpoint,
      domain: state.domain,
      A: state.A.response,
      AAAA: state.AAAA.response,
    },
    null,
    2
  );

  const hasAnyResponse = Boolean(state.A.response || state.AAAA.response);

  return (
    <div className="space-y-5">
      {/* Provider context row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono">{provider.host}</span>
          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
          <span>{provider.regionNote}</span>
          {dnssecValidated && !isLoading && (
            <>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                DNSSEC AD
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <a
            href={provider.docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            API docs
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
          </a>
          <button
            type="button"
            onClick={() => onRefresh(providerId)}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCw
              className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            Refresh
          </button>
        </div>
      </div>

      {/* Record tables */}
      <div className="grid grid-cols-1 gap-5">
        <RecordTable result={state.A} onRetry={() => onRefresh(providerId)} />
        <RecordTable result={state.AAAA} onRetry={() => onRefresh(providerId)} />
      </div>

      {/* Raw JSON collapsible inspector */}
      {hasAnyResponse && (
        <div className="pt-1">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setShowRaw((prev) => !prev)}
              aria-expanded={showRaw}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 transition-colors cursor-pointer py-1"
            >
              {showRaw ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              {showRaw ? 'Hide raw JSON response' : 'View raw JSON response'}
            </button>
            {showRaw && (
              <CopyButton
                value={rawPayload}
                label="Copy raw JSON response"
                showText
                className="px-2 py-1"
              />
            )}
          </div>
          {showRaw && (
            <pre className="mt-2 p-4 rounded-xl bg-slate-900 dark:bg-slate-900/90 text-slate-100 border border-slate-800 overflow-x-auto text-xs font-mono leading-relaxed max-h-96">
              {rawPayload}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
