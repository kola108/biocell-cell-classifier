import { Injectable, signal, type Signal } from '@angular/core';

export type Theme = 'light' | 'dark';

const STORAGE_KEY = 'biocell.theme';

/**
 * App-wide light/dark theme. Resolves initial theme from saved preference, then
 * the OS `prefers-color-scheme`, defaulting to light. Applies the choice by
 * setting `data-theme` on <html> (CSS variables in styles.scss do the rest) and
 * persists it. This is the public API components inject (acts as its own facade).
 */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly _theme = signal<Theme>(this.resolveInitialTheme());
  readonly theme: Signal<Theme> = this._theme.asReadonly();

  constructor() {
    this.applyTheme(this._theme());
  }

  toggle(): void {
    this.setTheme(this._theme() === 'dark' ? 'light' : 'dark');
  }

  setTheme(theme: Theme): void {
    this._theme.set(theme);
    this.applyTheme(theme);
  }

  private resolveInitialTheme(): Theme {
    const stored = this.readStored();
    if (stored) {
      return stored;
    }
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ?? false;
    return prefersDark ? 'dark' : 'light';
  }

  private applyTheme(theme: Theme): void {
    document.documentElement.setAttribute('data-theme', theme);
    this.writeStored(theme);
  }

  private readStored(): Theme | null {
    try {
      const value = localStorage.getItem(STORAGE_KEY);
      return value === 'dark' || value === 'light' ? value : null;
    } catch {
      return null;
    }
  }

  private writeStored(theme: Theme): void {
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // Ignore storage failures (private mode, disabled storage, etc.).
    }
  }
}
