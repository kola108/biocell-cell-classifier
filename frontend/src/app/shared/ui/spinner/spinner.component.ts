import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Presentational loading spinner. Inherits color from text (currentColor). */
@Component({
  selector: 'app-spinner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './spinner.component.html',
})
export class SpinnerComponent {
  readonly large = input(false);
  readonly label = input('Loading');
}
