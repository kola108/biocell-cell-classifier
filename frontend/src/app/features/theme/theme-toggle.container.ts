import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ThemeToggleComponent } from '../../shared/ui/theme-toggle/theme-toggle.component';
import { ThemeService } from '../../core/theme/theme.service';

/** Smart container: wires the ThemeService to the toggle button. */
@Component({
  selector: 'app-theme-toggle-container',
  imports: [ThemeToggleComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './theme-toggle.container.html',
})
export class ThemeToggleContainer {
  protected readonly theme = inject(ThemeService);
}
