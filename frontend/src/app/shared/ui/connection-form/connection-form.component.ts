import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Presentational: API base URL + a status line. No injected services. */
@Component({
  selector: 'app-connection-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './connection-form.component.html',
})
export class ConnectionFormComponent {
  readonly apiBaseUrl = input.required<string>();
  readonly statusText = input<string>('');

  readonly baseUrlChange = output<string>();
  readonly check = output<void>();

  protected onBaseUrl(event: Event): void {
    this.baseUrlChange.emit((event.target as HTMLInputElement).value);
  }
}
