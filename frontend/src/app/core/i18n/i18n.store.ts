import { Injectable, signal } from '@angular/core';
import { LANGS, LANGUAGES, TRANSLATIONS, type Lang } from './translations';

const STORAGE_KEY = 'biocell.lang';

/** Pick the initial language: saved choice → browser language → English. */
function detectInitialLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && (LANGS as readonly string[]).includes(saved)) {
      return saved as Lang;
    }
  } catch {
    /* ignore storage errors */
  }
  const nav = typeof navigator !== 'undefined' ? navigator.language.slice(0, 2) : 'en';
  return (LANGS as readonly string[]).includes(nav) ? (nav as Lang) : 'en';
}

/**
 * Runtime translation state. The current `lang` is a signal: reading it (directly
 * or via `translate()`) inside a template makes that view re-render when the
 * language changes, so switching is live (no reload). See the `t` pipe for use
 * inside presentational components.
 */
@Injectable({ providedIn: 'root' })
export class I18nStore {
  private readonly _lang = signal<Lang>(detectInitialLang());
  readonly lang = this._lang.asReadonly();
  readonly languages = LANGUAGES;

  constructor() {
    this.applyDocumentLang(this._lang());
  }

  setLang(lang: Lang): void {
    if (lang === this._lang() || !(LANGS as readonly string[]).includes(lang)) {
      return;
    }
    this._lang.set(lang);
    this.applyDocumentLang(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* ignore storage errors */
    }
  }

  /** Translate a key for the current language, interpolating `{name}` params. */
  translate(key: string, params?: Record<string, string | number>): string {
    const lang = this._lang();
    let text = TRANSLATIONS[lang][key] ?? TRANSLATIONS.en[key] ?? key;
    if (params) {
      for (const [name, value] of Object.entries(params)) {
        text = text.replaceAll(`{${name}}`, String(value));
      }
    }
    return text;
  }

  private applyDocumentLang(lang: Lang): void {
    try {
      document.documentElement.lang = lang;
    } catch {
      /* non-browser env */
    }
  }
}
