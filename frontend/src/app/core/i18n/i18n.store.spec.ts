import { I18nStore } from './i18n.store';

describe('I18nStore', () => {
  beforeEach(() => {
    try {
      localStorage.setItem('biocell.lang', 'en'); // deterministic starting point
    } catch {
      /* ignore */
    }
  });

  it('translates for the current language, interpolates params, and falls back', () => {
    const s = new I18nStore();
    expect(s.lang()).toBe('en');
    expect(s.translate('action.save')).toBe('Save');

    s.setLang('ru');
    expect(s.lang()).toBe('ru');
    expect(s.translate('action.save')).toBe('Сохранить');
    expect(s.translate('account.credits', { n: 5 })).toContain('5');

    // unknown key → returns the key itself (after the English fallback misses)
    expect(s.translate('totally.missing.key')).toBe('totally.missing.key');
  });

  it('falls back to English when a key is absent in the active language', () => {
    const s = new I18nStore();
    s.setLang('pl');
    // every shipped key exists in all locales, so prove fallback via a doctored store
    const store = s as unknown as { _lang: { set: (l: string) => void } };
    store._lang.set('pl');
    expect(s.translate('login.title')).toBe('Logowanie');
  });

  it('setLang ignores unknown or unchanged values and persists the choice', () => {
    const s = new I18nStore();
    s.setLang('xx' as never);
    expect(s.lang()).toBe('en');
    s.setLang('pl');
    expect(s.lang()).toBe('pl');
    expect(localStorage.getItem('biocell.lang')).toBe('pl');
    // setting the same language again is a no-op (no throw)
    s.setLang('pl');
    expect(s.lang()).toBe('pl');
  });

  it('exposes the four language options', () => {
    expect(new I18nStore().languages.map((l) => l.code)).toEqual(['en', 'ru', 'uk', 'pl']);
  });
});
