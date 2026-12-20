/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Moon, Search, Sun, X } from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useRef, useState } from 'react';
import { CompareView } from '@/src/components/CompareView';
import { ProviderResultPanel } from '@/src/components/ProviderResultPanel';
import {
  createIdleResult,
  createLoadingResult,
  DNS_PROVIDERS,
  EXAMPLE_DOMAINS,
  formatDuration,
  isValidDomain,
  normalizeDomain,
  queryDoHRecord,
} from '@/src/lib/dns';
import type {
  ActiveTab,
  LookupHistoryItem,
  ProviderId,
  ProviderQueryState,
} from '@/src/types/dns';

const STORAGE_HISTORY_KEY = 'doh-lookup-history-v1';
const STORAGE_THEME_KEY = 'doh-lookup-theme-v1';
const MAX_HISTORY = 8;

function loadHistory(): LookupHistoryItem[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is LookupHistoryItem =>
          typeof item?.domain === 'string' && typeof item?.timestamp === 'number'
      )
      .slice(0, MAX_HISTORY);
  } catch {
    return [];
  }
}

function saveHistory(items: LookupHistoryItem[]) {
  try {
    window.localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

function getInitialTheme(): 'light' | 'dark' {
  try {
    const saved = window.localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage read errors
  }
  if (typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    return 'dark';
  }
  return 'light';
}

function getInitialTab(): ActiveTab {
  if (typeof window === 'undefined') return 'cloudflare';
  const param = new URLSearchParams(window.location.search).get('provider');
  if (param === 'cloudflare' || param === 'google' || param === 'alidns' || param === 'all') {
    return param;
  }
  return 'cloudflare';
}

function getInitialDomain(): string {
  if (typeof window === 'undefined') return '';
  const param = new URLSearchParams(window.location.search).get('domain');
  return param ? normalizeDomain(param) : '';
}

function createEmptyProviderState(domain: string): ProviderQueryState {
  return {
    domain,
    A: createIdleResult('A'),
    AAAA: createIdleResult('AAAA'),
  };
}

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(getInitialTheme);
  const [inputValue, setInputValue] = useState<string>(getInitialDomain);
  const [activeDomain, setActiveDomain] = useState<string>('');
  const [activeTab, setActiveTab] = useState<ActiveTab>(getInitialTab);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [results, setResults] = useState<Partial<Record<ProviderId, ProviderQueryState>>>({});
  const [history, setHistory] = useState<LookupHistoryItem[]>(loadHistory);

  const inputRef = useRef<HTMLInputElement>(null);
  const abortControllersRef = useRef<Partial<Record<ProviderId, AbortController>>>({});
  const activeDomainRef = useRef<string>('');
  const didAutoRunRef = useRef(false);

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    try {
      window.localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  // Global "/" shortcut to focus search bar
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Cancel any in-flight requests on unmount
  useEffect(() => {
    const controllers = abortControllersRef.current;
    return () => {
      Object.values(controllers).forEach((c) => c?.abort());
    };
  }, []);

  const syncUrlParams = useCallback((domain: string, tab: ActiveTab) => {
    try {
      const url = new URL(window.location.href);
      if (domain) {
        url.searchParams.set('domain', domain);
      } else {
        url.searchParams.delete('domain');
      }
      url.searchParams.set('provider', tab);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history API restrictions
    }
  }, []);

  const pushHistory = useCallback((domain: string) => {
    setHistory((prev) => {
      const next = [
        { domain, timestamp: Date.now() },
        ...prev.filter((item) => item.domain !== domain),
      ].slice(0, MAX_HISTORY);
      saveHistory(next);
      return next;
    });
  }, []);

  const runProviderQuery = useCallback(async (providerId: ProviderId, domain: string) => {
    abortControllersRef.current[providerId]?.abort();
    const controller = new AbortController();
    abortControllersRef.current[providerId] = controller;

    setResults((prev) => ({
      ...prev,
      [providerId]: {
        domain,
        A: createLoadingResult('A'),
        AAAA: createLoadingResult('AAAA'),
      },
    }));

    try {
      const [aResult, aaaaResult] = await Promise.all([
        queryDoHRecord(providerId, domain, 'A', controller.signal),
        queryDoHRecord(providerId, domain, 'AAAA', controller.signal),
      ]);

      // Guard against stale responses after a new domain lookup started
      if (activeDomainRef.current !== domain) return;

      setResults((prev) => ({
        ...prev,
        [providerId]: {
          domain,
          A: aResult,
          AAAA: aaaaResult,
        },
      }));
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
    }
  }, []);

  const runLookup = useCallback(
    (rawDomain: string, targetTab: ActiveTab = activeTab) => {
      const normalized = normalizeDomain(rawDomain);
      if (!normalized) {
        setValidationError('Enter a domain name to look up.');
        return;
      }
      if (!isValidDomain(normalized)) {
        setValidationError('Enter a valid domain name such as example.com or sub.example.com.');
        return;
      }

      setValidationError(null);
      setInputValue(normalized);
      setActiveDomain(normalized);
      activeDomainRef.current = normalized;
      pushHistory(normalized);
      syncUrlParams(normalized, targetTab);

      // Abort previous requests across all providers before starting fresh lookup
      Object.values(abortControllersRef.current).forEach((c) => c?.abort());
      abortControllersRef.current = {};

      // Reset stored states so tabs reflect the new domain immediately
      setResults({});

      if (targetTab === 'all') {
        DNS_PROVIDERS.forEach((p) => {
          void runProviderQuery(p.id, normalized);
        });
      } else {
        void runProviderQuery(targetTab, normalized);
      }
    },
    [activeTab, pushHistory, runProviderQuery, syncUrlParams]
  );

  // Auto-run if loaded with ?domain=... query param
  useEffect(() => {
    if (didAutoRunRef.current) return;
    didAutoRunRef.current = true;
    const initial = getInitialDomain();
    if (initial && isValidDomain(initial)) {
      runLookup(initial, getInitialTab());
    }
  }, [runLookup]);

  const handleTabChange = (nextTab: ActiveTab) => {
    setActiveTab(nextTab);
    syncUrlParams(activeDomain, nextTab);

    if (!activeDomain) return;

    if (nextTab === 'all') {
      DNS_PROVIDERS.forEach((provider) => {
        const existing = results[provider.id];
        if (!existing || existing.domain !== activeDomain) {
          void runProviderQuery(provider.id, activeDomain);
        }
      });
    } else {
      const existing = results[nextTab];
      if (!existing || existing.domain !== activeDomain) {
        void runProviderQuery(nextTab, activeDomain);
      }
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    runLookup(inputValue, activeTab);
  };

  const handleRefreshProvider = (providerId: ProviderId) => {
    if (!activeDomain) return;
    void runProviderQuery(providerId, activeDomain);
  };

  const handleRefreshAll = () => {
    if (!activeDomain) return;
    DNS_PROVIDERS.forEach((provider) => {
      void runProviderQuery(provider.id, activeDomain);
    });
  };

  const handleClearHistory = () => {
    setHistory([]);
    saveHistory([]);
  };

  const handleClearInput = () => {
    setInputValue('');
    setValidationError(null);
    inputRef.current?.focus();
  };

  const activeProviderTiming = (providerId: ProviderId): string | null => {
    const state = results[providerId];
    if (!state || state.domain !== activeDomain) return null;
    if (state.A.loading || state.AAAA.loading) return '...';
    const times = [state.A.durationMs, state.AAAA.durationMs].filter(
      (v): v is number => v !== null
    );
    if (times.length === 0) return null;
    const avg = times.reduce((sum, v) => sum + v, 0) / times.length;
    return formatDuration(avg);
  };

  const anyActiveLoading =
    activeTab === 'all'
      ? DNS_PROVIDERS.some(
          (p) => results[p.id]?.A.loading || results[p.id]?.AAAA.loading
        )
      : Boolean(results[activeTab]?.A.loading || results[activeTab]?.AAAA.loading);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Top Bar */}
      <header className="border-b border-slate-200/80 dark:border-slate-800/80 bg-white/80 dark:bg-slate-950/80 backdrop-blur-sm">
        <div className="max-w-5xl mx-auto px-5 sm:px-6 h-14 flex items-center justify-between gap-6">
          <a
            href={window.location.pathname}
            className="text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            DoH Lookup
          </a>

          <button
            type="button"
            onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {theme === 'light' ? (
              <>
                <Moon className="w-4 h-4" aria-hidden="true" />
                <span>Dark</span>
              </>
            ) : (
              <>
                <Sun className="w-4 h-4" aria-hidden="true" />
                <span>Light</span>
              </>
            )}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-5 sm:px-6 py-8 sm:py-12">
        {/* Hero / Search Anchor */}
        <section aria-label="Domain lookup form" className="mb-8">
          <div className="mb-6">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 [text-wrap:balance]">
              Browser-local DNS lookup
            </h1>
            <p className="mt-1.5 text-sm sm:text-[15px] text-slate-600 dark:text-slate-400 max-w-2xl">
              Query A and AAAA records directly from Cloudflare, Google, or AliDNS over HTTPS—no proxy server, no ads.
            </p>
          </div>

          <form onSubmit={handleSubmit} noValidate className="space-y-2.5">
            <div className="flex flex-col sm:flex-row gap-2.5">
              <div className="relative flex-1 min-w-0">
                <Search
                  className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  ref={inputRef}
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={inputValue}
                  onChange={(e) => {
                    setInputValue(e.target.value);
                    if (validationError) setValidationError(null);
                  }}
                  placeholder="Enter a domain name (e.g. example.com)"
                  aria-label="Domain name"
                  aria-invalid={Boolean(validationError)}
                  className={`w-full h-12 pl-10 pr-16 rounded-xl bg-white dark:bg-slate-900 border font-mono text-[15px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 placeholder:font-sans focus:outline-none focus:ring-2 transition-colors ${
                    validationError
                      ? 'border-red-400 dark:border-red-500 focus:ring-red-500/30'
                      : 'border-slate-300 dark:border-slate-700 focus:border-blue-600 dark:focus:border-blue-500 focus:ring-blue-600/20'
                  }`}
                />
                {inputValue ? (
                  <button
                    type="button"
                    onClick={handleClearInput}
                    aria-label="Clear domain input"
                    className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer transition-colors"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                ) : (
                  <kbd
                    aria-hidden="true"
                    className="hidden sm:inline-flex items-center justify-center w-6 h-6 text-xs font-mono text-slate-400 dark:text-slate-500 border border-slate-200 dark:border-slate-700 rounded-md absolute right-3 top-1/2 -translate-y-1/2 select-none"
                  >
                    /
                  </kbd>
                )}
              </div>

              <button
                type="submit"
                disabled={anyActiveLoading && normalizeDomain(inputValue) === activeDomain}
                className="h-12 px-7 rounded-xl bg-blue-700 hover:bg-blue-800 active:bg-blue-900 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                Lookup
              </button>
            </div>

            {validationError && (
              <p role="alert" className="text-xs font-medium text-red-700 dark:text-red-400">
                {validationError}
              </p>
            )}
          </form>

          {/* Quick Examples & Recent History */}
          <div className="mt-4 flex flex-col gap-2 text-xs">
            <div className="flex items-center gap-2 flex-wrap text-slate-500 dark:text-slate-400">
              <span className="shrink-0">Try:</span>
              {EXAMPLE_DOMAINS.map((domain, idx) => (
                <span key={domain} className="inline-flex items-center gap-2">
                  {idx > 0 && (
                    <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                  )}
                  <button
                    type="button"
                    onClick={() => runLookup(domain, activeTab)}
                    className="font-mono text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 hover:underline underline-offset-4 cursor-pointer transition-colors"
                  >
                    {domain}
                  </button>
                </span>
              ))}
            </div>

            {history.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap text-slate-500 dark:text-slate-400">
                <span className="shrink-0">Recent:</span>
                {history.map((item, idx) => (
                  <span key={item.domain} className="inline-flex items-center gap-2">
                    {idx > 0 && (
                      <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                    )}
                    <button
                      type="button"
                      onClick={() => runLookup(item.domain, activeTab)}
                      className={`font-mono hover:text-blue-700 dark:hover:text-blue-400 hover:underline underline-offset-4 cursor-pointer transition-colors ${
                        item.domain === activeDomain
                          ? 'text-blue-700 dark:text-blue-400 font-medium'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {item.domain}
                    </button>
                  </span>
                ))}
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className="text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300 cursor-pointer transition-colors"
                >
                  Clear
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Provider Tabs */}
        <div className="mb-6 flex items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 overflow-x-auto">
          <div role="tablist" aria-label="DNS provider" className="flex items-center gap-1 -mb-px">
            {DNS_PROVIDERS.map((provider) => {
              const isSelected = activeTab === provider.id;
              const timing = activeProviderTiming(provider.id);

              return (
                <button
                  key={provider.id}
                  type="button"
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => handleTabChange(provider.id)}
                  className={`relative inline-flex items-center gap-2 px-3.5 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:bg-slate-100 dark:focus-visible:bg-slate-800/60 ${
                    isSelected
                      ? 'border-blue-700 dark:border-blue-500 text-slate-900 dark:text-slate-100'
                      : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <span>{provider.name}</span>
                  {timing && (
                    <span className="font-mono text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                      {timing}
                    </span>
                  )}
                </button>
              );
            })}

            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'all'}
              onClick={() => handleTabChange('all')}
              className={`relative inline-flex items-center px-3.5 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:bg-slate-100 dark:focus-visible:bg-slate-800/60 ${
                activeTab === 'all'
                  ? 'border-blue-700 dark:border-blue-500 text-slate-900 dark:text-slate-100'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              All providers
            </button>
          </div>
        </div>

        {/* Results or Initial Empty State */}
        {!activeDomain ? (
          <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 px-6 py-12 text-center">
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Ready to query
            </h2>
            <p className="mt-1.5 text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              Enter any domain above or choose an example to inspect its A (IPv4) and AAAA (IPv6) records directly from your browser.
            </p>
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 max-w-2xl mx-auto text-left pt-6 border-t border-slate-100 dark:border-slate-800">
              {DNS_PROVIDERS.map((provider) => (
                <button
                  key={provider.id}
                  type="button"
                  onClick={() => setActiveTab(provider.id)}
                  className={`rounded-lg p-3 transition-colors text-left cursor-pointer border ${
                    activeTab === provider.id
                      ? 'border-blue-200 dark:border-blue-900/70 bg-blue-50/50 dark:bg-blue-950/20'
                      : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {provider.name}
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
                    {provider.host}
                  </div>
                  <div className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                    {provider.regionNote}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : activeTab === 'all' ? (
          <CompareView
            domain={activeDomain}
            results={results}
            onSelectProvider={(id) => handleTabChange(id)}
            onRefreshAll={handleRefreshAll}
          />
        ) : (
          <ProviderResultPanel
            providerId={activeTab}
            state={
              results[activeTab]?.domain === activeDomain
                ? results[activeTab]!
                : createEmptyProviderState(activeDomain)
            }
            onRefresh={handleRefreshProvider}
          />
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200/80 dark:border-slate-800/80 mt-auto">
        <div className="max-w-5xl mx-auto px-5 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <p>
            Requests go directly from your browser with <span className="font-mono">no-referrer</span> enabled. History stays in local storage.
          </p>
          <div className="flex items-center gap-3 shrink-0">
            {DNS_PROVIDERS.map((provider, idx) => (
              <span key={provider.id} className="inline-flex items-center gap-3">
                {idx > 0 && (
                  <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                )}
                <a
                  href={provider.docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap"
                >
                  {provider.name} DoH
                </a>
              </span>
            ))}
          </div>
        </div>
      </footer>
    </div>
  );
}
