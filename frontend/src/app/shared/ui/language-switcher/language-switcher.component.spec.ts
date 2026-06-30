import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { LanguageSwitcherComponent } from './language-switcher.component';
import type { Lang } from '../../../core/i18n/translations';

function render(current: Lang = 'en'): ComponentFixture<LanguageSwitcherComponent> {
  const fixture = TestBed.createComponent(LanguageSwitcherComponent);
  fixture.componentRef.setInput('languages', [
    { code: 'en', label: 'English' },
    { code: 'ru', label: 'Русский' },
  ]);
  fixture.componentRef.setInput('current', current);
  fixture.detectChanges();
  return fixture;
}

describe('LanguageSwitcherComponent', () => {
  it('renders a flag + label pill per language and marks the current one', () => {
    const el = render('ru').nativeElement as HTMLElement;
    const buttons = Array.from(el.querySelectorAll('.lang-opt')) as HTMLButtonElement[];
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['English', 'Русский']);
    expect(buttons.every((b) => b.querySelector('svg.flag'))).toBe(true);
    const on = el.querySelector('.lang-opt.is-on') as HTMLButtonElement;
    expect(on.textContent?.trim()).toBe('Русский');
    expect(on.getAttribute('aria-pressed')).toBe('true');
  });

  it('emits the picked code', () => {
    const fixture = render('en');
    let picked: Lang | undefined;
    fixture.componentInstance.selected.subscribe((l) => (picked = l));
    const ru = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('.lang-opt')).find(
      (b) => b.textContent?.trim() === 'Русский',
    ) as HTMLButtonElement;
    ru.click();
    expect(picked).toBe('ru');
  });
});
