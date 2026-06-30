import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { Lang } from '../../../core/i18n/translations';

/** Presentational: a row of language buttons; emits the picked code. */
@Component({
  selector: 'app-language-switcher',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './language-switcher.component.html',
})
export class LanguageSwitcherComponent {
  readonly languages = input<{ code: Lang; label: string }[]>([]);
  readonly current = input<Lang>('en');
  readonly selected = output<Lang>();
}
