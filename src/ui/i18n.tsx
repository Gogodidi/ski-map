import React, { createContext, useContext, useMemo } from 'react';
import type { SupportedLocale } from './locales.ts';

interface I18nValue {
  locale: SupportedLocale;
  messages: Record<string, unknown>;
  setLocale?: (locale: SupportedLocale) => void;
}

const I18nContext = createContext<I18nValue | null>(null);

export function I18nProvider({
  locale,
  messages,
  setLocale,
  children,
}: {
  locale: SupportedLocale;
  messages: Record<string, unknown>;
  setLocale?: (locale: SupportedLocale) => void;
  children: React.ReactNode;
}) {
  const value = useMemo(
    () => ({ locale, messages, setLocale }),
    [locale, messages, setLocale],
  );
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

function useI18n(): I18nValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('I18nProvider required');
  return ctx;
}

export function useLocale(): SupportedLocale {
  return useI18n().locale;
}

export function useSetLocale(): ((locale: SupportedLocale) => void) | undefined {
  return useI18n().setLocale;
}

export function useMessages<T = unknown>(namespace: string): T {
  const msg = useI18n().messages[namespace];
  if (!msg) throw new Error(`Messages of "${namespace}" are not provided here`);
  return msg as T;
}

export function formatTemplate(
  template: string,
  params: Record<string, unknown> = {},
  locale?: string,
): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key) => {
    const val = params[key];
    if (val === undefined) return match;
    if (typeof val === 'number' && locale) {
      return new Intl.NumberFormat(locale).format(val);
    }
    return String(val);
  });
}

export function useFormat() {
  const locale = useLocale();
  return (template: string, params?: Record<string, unknown>) =>
    formatTemplate(template, params, locale);
}
