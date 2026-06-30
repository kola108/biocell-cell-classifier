import { TestBed } from '@angular/core/testing';
import { ThemeToggleComponent } from './theme-toggle.component';

describe('ThemeToggleComponent', () => {
  it('labels for the target theme and emits toggle on click', () => {
    const fixture = TestBed.createComponent(ThemeToggleComponent);
    fixture.componentRef.setInput('theme', 'light');
    fixture.detectChanges();

    let toggled = false;
    fixture.componentInstance.toggleTheme.subscribe(() => (toggled = true));

    const btn: HTMLButtonElement = fixture.nativeElement.querySelector('button');
    expect(btn.getAttribute('aria-label')).toContain('dark');
    btn.click();
    expect(toggled).toBe(true);

    fixture.componentRef.setInput('theme', 'dark');
    fixture.detectChanges();
    expect(btn.getAttribute('aria-label')).toContain('light');
  });
});
