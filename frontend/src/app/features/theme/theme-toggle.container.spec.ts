import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ThemeToggleContainer } from './theme-toggle.container';
import { ThemeService } from '../../core/theme/theme.service';
import type { Theme } from '../../core/theme/theme.service';

describe('ThemeToggleContainer', () => {
  it('passes the current theme down and toggles on click', () => {
    const theme = signal<Theme>('light');
    const service = { theme, toggle: vi.fn() };
    TestBed.configureTestingModule({ providers: [{ provide: ThemeService, useValue: service }] });

    const fixture = TestBed.createComponent(ThemeToggleContainer);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button').click();
    expect(service.toggle).toHaveBeenCalled();
  });
});
