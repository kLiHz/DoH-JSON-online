import { AlertCircle, CheckCircle2, Info, RotateCw } from 'lucide-react';
import { CopyButton } from '@/src/components/CopyButton';
import {
  formatDuration,
  formatTtlHuman,
  getRcodeInfo,
  getRecordTypeLabel,
  stripTrailingDot,
} from '@/src/lib/dns';
import type { SingleTypeResult } from '@/src/types/dns';

interface RecordTableProps {
  result: SingleTypeResult;
  onRetry?: () => void;
}

export function RecordTable({ result, onRetry }: RecordTableProps) {
  const { recordType, loading, error, response, durationMs } = result;
  const familyLabel = recordType === 'A' ? 'IPv4 addresses' : 'IPv6 addresses';
  const answers = response?.Answer ?? [];
  const rcode = response ? getRcodeInfo(response.Status) : null;
  const authorityRecords = Array.isArray(response?.Authority) ? response.Authority : [];

  const targetTypeCode = recordType === 'A' ? 1 : 28;
  const targetCount = answers.filter((a) => a.type === targetTypeCode).length;
  const hasCname = answers.some((a) => a.type === 5);

  const allValuesText = answers
    .filter((a) => a.type === targetTypeCode)
    .map((a) => a.data)
    .join('\n');

  return (
    <section
      aria-label={`${recordType} records`}
      className="flex flex-col rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden"
    >
      {/* Section Header */}
      <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-slate-100 dark:border-slate-800/80">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2.5 flex-wrap">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100 tracking-tight">
              {recordType} Records
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {familyLabel}
            </span>
          </div>

          <div className="mt-1 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 flex-wrap font-mono tabular-nums">
            {loading ? (
              <span>Querying resolver...</span>
            ) : error ? (
              <span className="inline-flex items-center gap-1 text-red-700 dark:text-red-400 font-sans font-medium">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Request failed
              </span>
            ) : rcode ? (
              <>
                <span
                  className={`inline-flex items-center gap-1 font-medium ${
                    rcode.severity === 'error'
                      ? 'text-red-700 dark:text-red-400'
                      : targetCount > 0
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {rcode.severity === 'error' ? (
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : targetCount > 0 ? (
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  {rcode.label}
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span>{formatDuration(durationMs)}</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <span className="font-sans">
                  {targetCount} {targetCount === 1 ? 'record' : 'records'}
                  {hasCname ? ' (via CNAME)' : ''}
                </span>
              </>
            ) : (
              <span>Waiting for query</span>
            )}
          </div>
        </div>

        {allValuesText && !loading && !error && (
          <CopyButton
            value={allValuesText}
            label={`Copy all ${recordType} addresses`}
            showText
            className="px-2.5 py-1.5 border border-slate-200 dark:border-slate-700"
          />
        )}
      </div>

      {/* Body */}
      <div className="flex-1">
        {loading ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800/80" aria-busy="true">
            {[0, 1].map((idx) => (
              <div key={idx} className="grid grid-cols-12 items-center gap-3 px-5 h-11">
                <div className="hidden sm:block sm:col-span-3 h-3.5 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                <div className="hidden sm:block sm:col-span-2 h-3.5 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                <div className="col-span-9 sm:col-span-5 h-3.5 rounded bg-slate-100 dark:bg-slate-800 animate-pulse" />
                <div className="col-span-3 sm:col-span-2 h-3.5 rounded bg-slate-100 dark:bg-slate-800 animate-pulse justify-self-end w-12" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="px-5 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="text-sm text-red-700 dark:text-red-400">
              {error}
            </div>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                Retry
              </button>
            )}
          </div>
        ) : answers.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-100 dark:border-slate-800/80 text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th scope="col" className="hidden sm:table-cell py-2.5 pl-5 pr-3 w-[30%]">Name</th>
                  <th scope="col" className="hidden sm:table-cell py-2.5 px-3 w-[12%]">Type</th>
                  <th scope="col" className="py-2.5 pl-5 pr-3 sm:pl-3">Data</th>
                  <th scope="col" className="py-2.5 pl-3 pr-5 w-[18%] text-right">TTL</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70 font-mono text-[13px] tabular-nums">
                {answers.map((record, index) => {
                  const typeLabel = getRecordTypeLabel(record.type);
                  const isTarget = record.type === targetTypeCode;
                  const cleanName = stripTrailingDot(record.name);
                  const cleanData =
                    record.type === 5 ? stripTrailingDot(record.data) : record.data;

                  return (
                    <tr
                      key={`${record.name}-${record.type}-${record.data}-${index}`}
                      className="group hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors duration-150"
                    >
                      <td className="hidden sm:table-cell py-3 pl-5 pr-3 text-slate-600 dark:text-slate-400 break-all align-middle">
                        {cleanName}
                      </td>
                      <td
                        className={`hidden sm:table-cell py-3 px-3 align-middle whitespace-nowrap font-medium ${
                          isTarget
                            ? 'text-blue-700 dark:text-blue-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {typeLabel}
                      </td>
                      <td className="py-3 pl-5 pr-3 sm:pl-3 align-middle">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span
                            className={`break-all ${
                              isTarget
                                ? 'text-slate-900 dark:text-slate-100 font-medium'
                                : 'text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {cleanData}
                          </span>
                          <CopyButton
                            value={cleanData}
                            label={`Copy ${cleanData}`}
                            className="p-1 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100"
                          />
                        </div>
                      </td>
                      <td
                        className="py-3 pl-3 pr-5 text-right text-slate-600 dark:text-slate-400 align-middle whitespace-nowrap"
                        title={`${record.TTL} seconds`}
                      >
                        <span>{formatTtlHuman(record.TTL)}</span>
                        <span className="ml-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                          ({record.TTL}s)
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="px-5 py-7 text-sm text-slate-500 dark:text-slate-400">
            <p className="font-medium text-slate-700 dark:text-slate-300">
              {rcode?.severity === 'error'
                ? rcode.description
                : `No ${recordType} records returned`}
            </p>
            {authorityRecords.length > 0 && (
              <p className="mt-1.5 text-xs font-mono text-slate-500 dark:text-slate-400 break-all">
                Authority: {stripTrailingDot(authorityRecords[0].name)} ({getRecordTypeLabel(authorityRecords[0].type)}, TTL {authorityRecords[0].TTL}s)
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
