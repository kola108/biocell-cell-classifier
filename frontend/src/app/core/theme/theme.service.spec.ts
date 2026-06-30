import { TestBed } from '@angular/core/testing';
import { ThemeService } from './theme.service';

describe('ThemeService', () => {
  function setMatchMedia(matches: boolean): void {
    (window as any).matchMedia = () => ({ matches });
  }

  function inject(): ThemeService {
    TestBed.configureTestingModule({});
    return TestBed.inject(ThemeService);
  }

  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
    setMatchMedia(false);
  });

  it('defaults to light with no stored value and no dark preference', () => {
    const svc = inject();
    expect(svc.theme()).toBe('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
  });

  it('uses dark when the OS prefers dark', () => {
    setMatchMedia(true);
    expect(inject().theme()).toBe('dark');
  });

  it('falls back to light when matchMedia is unavailable', () => {
    delete (window as any).matchMedia;
    expect(inject().theme()).toBe('light');
  });

  it('prefers a stored theme over OS preference', () => {
    localStorage.setItem('biocell.theme', 'dark');
    setMatchMedia(false);
    expect(inject().theme()).toBe('dark');
  });

  it('toggle flips, applies, and persists', () => {
    const svc = inject();
    svc.toggle();
    expect(svc.theme()).toBe('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem('biocell.theme')).toBe('dark');
    svc.toggle();
    expect(svc.theme()).toBe('light');
  });

  it('setTheme applies a specific theme', () => {
    const svc = inject();
    svc.setTheme('dark');
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
  });

  it('survives storage read/write failures', () => {
    const origGet = Storage.prototype.getItem;
    const origSet = Storage.prototype.setItem;
    Storage.prototype.getItem = () => {
      throw new Error('blocked');
    };
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
    expect(() => inject().toggle()).not.toThrow();
    Storage.prototype.getItem = origGet;
    Storage.prototype.setItem = origSet;
  });
});
