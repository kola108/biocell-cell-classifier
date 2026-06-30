import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { Theme } from '../../../core/theme/theme.service';

/** Presentational: shows the current theme and emits a toggle request. */
@Component({
  selector: 'app-theme-toggle',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './theme-toggle.component.html',
})
export class ThemeToggleComponent {
  readonly theme = input.required<Theme>();
  readonly toggleTheme = output<void>();

  protected label(): string {
    return this.theme() === 'dark' ? 'Switch to light theme' : 'Switch to dark theme';
  }
}
