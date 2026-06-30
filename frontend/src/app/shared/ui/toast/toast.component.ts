import { ChangeDetectionStrategy, Component, effect, input, output } from '@angular/core';

/**
 * Presentational transient toast. Shows `message` (already-localized text) when
 * non-null and auto-dismisses after a few seconds; also dismissable by click.
 */
@Component({
  selector: 'app-toast',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './toast.component.html',
})
export class ToastComponent {
  readonly message = input<string | null>(null);
  /** Auto-dismiss delay in ms. */
  readonly duration = input(4000);
  readonly dismissed = output<void>();

  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    effect(() => {
      const msg = this.message();
      if (this.timer) {
        clearTimeout(this.timer);
        this.timer = null;
      }
      if (msg) {
        this.timer = setTimeout(() => this.dismissed.emit(), this.duration());
      }
    });
  }
}
