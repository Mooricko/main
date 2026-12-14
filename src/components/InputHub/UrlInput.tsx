import React, { useState, useEffect, useRef } from 'react';
import { 
  Globe, 
  ArrowRight, 
  Loader2, 
  X, 
  Clock, 
  FileText, 
  AlertCircle, 
  User,
  Sparkles,
  ShieldAlert
} from 'lucide-react';
import { isUrlString } from '../../services/import/detectInput';
import {
  fetchUrlPreview,
  isThirdPartyProxyConsentError,
  THIRD_PARTY_PROXIES,
  type ThirdPartyProxyId,
} from '../../services/import/extractUrl';
import {
  getTheme,
  getHighlightThemeTokens,
  getSemanticChipClass,
} from '../../utils/themeStyles';
import { HighlightColor, ReaderDocument, ThemeId, UrlPreviewData } from '../../types';

interface UrlInputProps {
  onImportUrl: (url: string, preloadedDoc?: ReaderDocument, approvedProxy?: ThirdPartyProxyId) => void;
  isLoading: boolean;
  highlightColor: HighlightColor;
  themeId?: ThemeId;
  disabled?: boolean;
  wpm?: number;
  externalUrl?: string;
  onUrlChange?: (url: string) => void;
}

type PreviewStatus = 'idle' | 'loading' | 'success' | 'proxy-consent' | 'error';

export const UrlInput: React.FC<UrlInputProps> = ({
  onImportUrl,
  isLoading,
  highlightColor,
  themeId = 'midnight',
  disabled = false,
  wpm = 300,
  externalUrl,
  onUrlChange,
}) => {
  const [url, setUrl] = useState(externalUrl || '');
  const [previewStatus, setPreviewStatus] = useState<PreviewStatus>('idle');
  const [previewData, setPreviewData] = useState<UrlPreviewData | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [activeProxyHost, setActiveProxyHost] = useState<string | null>(null);

  const abortControllerRef = useRef<AbortController | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const theme = getTheme(themeId);
  const highlightTokens = getHighlightThemeTokens(highlightColor, themeId);

  const isDetected = isUrlString(url);

  // Sync externalUrl if provided
  useEffect(() => {
    if (externalUrl !== undefined && externalUrl !== url) {
      setUrl(externalUrl);
    }
  }, [externalUrl]);

  // Trigger quick preview when a valid URL is detected (direct first-party / own backend ONLY)
  useEffect(() => {
    const trimmed = url.trim();

    if (!isUrlString(trimmed)) {
      setPreviewStatus('idle');
      setPreviewData(null);
      setPreviewError(null);
      setActiveProxyHost(null);
      abortControllerRef.current?.abort();
      return;
    }

    // If preview already loaded for this exact URL, don't re-fetch
    if (previewData && previewData.url.toLowerCase() === trimmed.toLowerCase()) {
      return;
    }

    // Abort previous fetch
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setPreviewStatus('loading');
    setPreviewError(null);
    setActiveProxyHost(null);

    const debounceTimer = setTimeout(async () => {
      try {
        const preview = await fetchUrlPreview(trimmed, wpm, controller.signal);
        if (!controller.signal.aborted) {
          setPreviewData(preview);
          setPreviewStatus('success');
        }
      } catch (err: any) {
        if (controller.signal.aborted) return;
        console.warn('URL preview error:', err);
        if (isThirdPartyProxyConsentError(err)) {
          setPreviewError(err.reason);
          setPreviewStatus('proxy-consent');
        } else {
          setPreviewError(err?.message || "Couldn't generate quick preview.");
          setPreviewStatus('error');
        }
      }
    }, 350);

    return () => {
      clearTimeout(debounceTimer);
      controller.abort();
    };
  }, [url, wpm]);

  const handleRetryWithApprovedProxy = async (proxyId: ThirdPartyProxyId) => {
    const trimmed = url.trim();
    if (!isUrlString(trimmed)) return;

    const proxyMeta = THIRD_PARTY_PROXIES.find((p) => p.id === proxyId);
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setPreviewStatus('loading');
    setPreviewError(null);
    setActiveProxyHost(proxyMeta?.host || proxyId);

    try {
      const preview = await fetchUrlPreview(trimmed, wpm, controller.signal, {
        approvedProxy: proxyId,
      });
      if (!controller.signal.aborted) {
        setPreviewData(preview);
        setPreviewStatus('success');
        setActiveProxyHost(null);
      }
    } catch (err: any) {
      if (controller.signal.aborted) return;
      setActiveProxyHost(null);
      if (isThirdPartyProxyConsentError(err)) {
        setPreviewError(err.reason);
        setPreviewStatus('proxy-consent');
      } else {
        setPreviewError(err?.message || "Couldn't extract this page.");
        setPreviewStatus('error');
      }
    }
  };

  const handleUrlChange = (newVal: string) => {
    setUrl(newVal);
    onUrlChange?.(newVal);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text')?.trim();
    if (pasted && isUrlString(pasted)) {
      handleUrlChange(pasted);
    }
  };

  const handleClear = () => {
    abortControllerRef.current?.abort();
    handleUrlChange('');
    setPreviewStatus('idle');
    setPreviewData(null);
    setPreviewError(null);
    inputRef.current?.focus();
  };

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!url.trim() || isLoading || disabled) return;

    // If we have a preloaded document from the preview, hand it over directly
    if (previewStatus === 'success' && previewData?.document) {
      onImportUrl(url.trim(), previewData.document);
    } else {
      onImportUrl(url.trim());
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleSubmit();
    }
  };

  // Derive domain display
  let domainDisplay = '';
  try {
    domainDisplay = new URL(url.startsWith('http') ? url : `https://${url}`).hostname.replace(/^www\./, '');
  } catch {
    domainDisplay = url.replace(/^https?:\/\//, '').split('/')[0];
  }

  return (
    <div className="w-full space-y-2.5">
      {/* Input Form Bar */}
      <form onSubmit={handleSubmit} className="relative flex items-center">
        <div className={`absolute left-3.5 top-1/2 -translate-y-1/2 ${theme.textMuted} pointer-events-none`}>
          <Globe className="w-4 h-4" />
        </div>

        <input
          id="url-import-input"
          ref={inputRef}
          type="text"
          value={url}
          onChange={(e) => handleUrlChange(e.target.value)}
          onPaste={handlePaste}
          onKeyDown={handleKeyDown}
          disabled={disabled || isLoading}
          placeholder="Paste article URL (e.g., https://example.com/article)..."
          className={`w-full pl-10 pr-28 py-2.5 border focus:border-red-500 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-1 focus:ring-red-500/50 transition-all ${theme.inputFieldClass}`}
        />

        {url && !isLoading && (
          <button
            type="button"
            onClick={handleClear}
            className={`absolute right-24 p-1 ${theme.textMuted} hover:${theme.textPrimary} rounded-lg hover:${theme.accentSurface} transition-colors`}
            title="Clear URL"
            aria-label="Clear URL"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}

        <button
          id="url-import-submit-button"
          type="submit"
          aria-label="Import link"
          disabled={!url.trim() || isLoading || disabled}
          style={
            url.trim() && !isLoading
              ? {
                  backgroundColor: highlightTokens.solidBgHex,
                  color: highlightTokens.solidTextHex,
                }
              : undefined
          }
          className={`absolute right-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
            url.trim() && !isLoading
              ? 'shadow-sm hover:brightness-110 active:scale-95 cursor-pointer'
              : theme.isLight
              ? 'bg-slate-200 text-slate-600 border border-slate-300 cursor-not-allowed'
              : 'bg-slate-800 text-slate-400 border border-slate-700 cursor-not-allowed'
          }`}
        >
          {isLoading ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Fetching...</span>
            </>
          ) : (
            <>
              <span>Import</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </>
          )}
        </button>
      </form>

      {/* QUICK PREVIEW SECTION */}

      {/* 1. Loading State */}
      {isDetected && previewStatus === 'loading' && !isLoading && (
        <div
          id="url-preview-loading"
          className={`p-3.5 rounded-xl border ${theme.inputBg} ${theme.borderClass} animate-in fade-in duration-200`}
        >
          <div className="flex items-center justify-between mb-2">
            <div className={`flex items-center gap-2 text-xs ${theme.textPrimary}`}>
              <Loader2 className={`w-3.5 h-3.5 animate-spin ${theme.isLight ? 'text-blue-700' : 'text-blue-400'}`} />
              <span className="font-medium">
                {activeProxyHost
                  ? `Fetching via ${activeProxyHost}...`
                  : 'Fetching article preview...'}
              </span>
            </div>
            {domainDisplay && (
              <span className={`text-[10px] px-2 py-0.5 rounded-md border font-mono ${getSemanticChipClass('neutral', theme.isLight)}`}>
                {domainDisplay}
              </span>
            )}
          </div>

          <div className="space-y-2 mt-2">
            <div className={`h-4 rounded animate-pulse w-3/4 ${theme.accentSurface}`}></div>
            <div className="flex items-center gap-2">
              <div className={`h-3 rounded animate-pulse w-20 ${theme.accentSurface}`}></div>
              <div className={`h-3 rounded animate-pulse w-24 ${theme.accentSurface}`}></div>
            </div>
          </div>
        </div>
      )}

      {/* 2. Success State: Rich Article Preview */}
      {isDetected && previewStatus === 'success' && previewData && !isLoading && (
        <div
          id="url-preview-card"
          className={`p-3.5 sm:p-4 rounded-xl border shadow-lg animate-in fade-in slide-in-from-top-1 duration-200 space-y-3 ${theme.inputBg} ${theme.borderClass}`}
        >
          {/* Header Metadata */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-mono ${getSemanticChipClass('blue', theme.isLight)}`}>
                <Globe className="w-3 h-3" />
                <span className="truncate max-w-[140px]">{previewData.domain}</span>
              </span>

              {previewData.author && (
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] ${getSemanticChipClass('neutral', theme.isLight)}`}>
                  <User className="w-3 h-3" />
                  <span className="truncate max-w-[120px]">{previewData.author}</span>
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={handleClear}
              className={`${theme.textMuted} hover:${theme.textPrimary} p-1 rounded-md hover:${theme.accentSurface} text-xs transition-colors shrink-0`}
              title="Clear preview"
              aria-label="Clear preview"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Article Title */}
          <div>
            <h4 className={`text-xs sm:text-sm font-semibold ${theme.textPrimary} leading-snug`}>
              {previewData.title}
            </h4>
            {previewData.excerpt && (
              <p className={`text-[11px] ${theme.textMuted} mt-1 line-clamp-2 leading-relaxed italic border-l-2 ${theme.borderClass} pl-2`}>
                "{previewData.excerpt}"
              </p>
            )}
          </div>

          {/* Key Metrics: Word Count & Estimated Read Time */}
          <div className={`flex flex-wrap items-center justify-between gap-2 pt-2 border-t ${theme.borderClass}`}>
            <div className="flex items-center gap-2 text-xs">
              <div
                id="url-preview-word-count"
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border font-medium ${getSemanticChipClass('emerald', theme.isLight)}`}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{previewData.wordCount.toLocaleString()} words</span>
              </div>

              <div
                id="url-preview-read-time"
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border ${getSemanticChipClass('neutral', theme.isLight)}`}
              >
                <Clock className="w-3.5 h-3.5" />
                <span>~{previewData.estimatedMinutes} min ({wpm} WPM)</span>
              </div>
            </div>

            {/* Commit Import Button */}
            <button
              id="url-preview-commit-button"
              type="button"
              onClick={() => handleSubmit()}
              style={{
                backgroundColor: highlightTokens.solidBgHex,
                color: highlightTokens.solidTextHex,
              }}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-md hover:brightness-110 active:scale-95 flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Import & Read</span>
              <ArrowRight className="w-3.5 h-3.5 ml-0.5" />
            </button>
          </div>
        </div>
      )}

      {/* 3. Explicit Third-Party Proxy Consent Prompt */}
      {isDetected && previewStatus === 'proxy-consent' && !isLoading && (
        <div
          id="url-proxy-consent-card"
          className={`p-3.5 rounded-xl border text-xs animate-in fade-in duration-150 space-y-2.5 ${getSemanticChipClass('amber', theme.isLight)}`}
        >
          <div className="flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold">
                Direct fetch failed — use a third-party proxy?
              </p>
              <p className="text-[11px] mt-0.5 leading-relaxed">
                {previewError ||
                  "Khoroos Reader couldn't fetch this page directly from its server."}
              </p>
              <p className={`text-[11px] mt-1 leading-relaxed ${theme.textPrimary}`}>
                Sending a URL to an external proxy shares that link with that service. Only proceed for public pages—avoid private, unlisted, or logged-in links.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 pt-1 select-none">
            {THIRD_PARTY_PROXIES.map((proxy) => (
              <button
                key={proxy.id}
                id={`url-proxy-approve-${proxy.id}`}
                type="button"
                onClick={() => handleRetryWithApprovedProxy(proxy.id)}
                title={proxy.description}
                className="px-2.5 py-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 text-white text-[11px] font-semibold transition-colors cursor-pointer"
              >
                Send to {proxy.host}
              </button>
            ))}
            <button
              type="button"
              onClick={handleClear}
              className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ml-auto ${getSemanticChipClass('neutral', theme.isLight)}`}
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* 4. Non-Proxyable Error State (e.g. blocked local URL, unsupported binary, invalid URL) */}
      {isDetected && previewStatus === 'error' && !isLoading && (
        <div
          id="url-preview-error"
          className={`p-3 rounded-xl border text-xs animate-in fade-in duration-150 space-y-2 ${getSemanticChipClass('red', theme.isLight)}`}
        >
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <p className="font-semibold">Unable to load this URL</p>
              <p className="text-[11px] mt-0.5">
                {previewError || 'This URL cannot be imported automatically. You can copy and paste the text below instead.'}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1 select-none">
            <button
              type="button"
              onClick={handleClear}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${getSemanticChipClass('neutral', theme.isLight)}`}
            >
              Clear
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
