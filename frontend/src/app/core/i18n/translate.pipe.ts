import { ChangeDetectorRef, Pipe, effect, inject, type PipeTransform } from '@angular/core';
import { I18nStore } from './i18n.store';

/**
 * `{{ 'some.key' | t }}` or `{{ 'cost' | t: { n: 100 } }}`.
 *
 * Impure so it re-evaluates after a language change. An effect on the language
 * signal marks the host view for check, so the switch is live even in OnPush /
 * zoneless presentational components (which use the pipe instead of injecting a
 * service, per the frontend architecture rules).
 */
@Pipe({ name: 't', standalone: true, pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18nStore);

  constructor() {
    const cdr = inject(ChangeDetectorRef);
    effect(() => {
      this.i18n.lang(); // track language changes
      cdr.markForCheck();
    });
  }

  transform(key: string, params?: Record<string, string | number>): string {
    return this.i18n.translate(key, params);
  }
}
