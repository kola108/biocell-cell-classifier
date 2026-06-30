import { ChangeDetectionStrategy, Component, signal } from '@angular/core';

/**
 * Presentational dropdown shell: a gear button that toggles a panel. The panel's
 * contents are projected (`<ng-content>`) so the shell stays dumb — the app shell
 * decides what goes inside (theme toggle, server status, …).
 */
@Component({
  selector: 'app-settings-menu',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './settings-menu.component.html',
})
export class SettingsMenuComponent {
  protected readonly open = signal(false);

  protected toggle(): void {
    this.open.update((v) => !v);
  }

  protected close(): void {
    this.open.set(false);
  }
}
