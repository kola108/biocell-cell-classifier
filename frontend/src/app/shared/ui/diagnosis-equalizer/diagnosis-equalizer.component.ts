import { ChangeDetectionStrategy, Component, effect, input, output, signal } from '@angular/core';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';

/**
 * Collapsible "equalizer" letting an admin hand-set a probe's per-disease
 * diagnoses — how similar the probe's images are to each condition's etalons.
 * Bars are percentages (0–100); `save` emits fits (0..1) keyed by condition,
 * omitting zeros. Presentational: state + values come via inputs/outputs only.
 *
 * In `paired` mode (exactly two complementary conditions, e.g. nuclear
 * Active/Passive) a single slider drives the first condition; the second is
 * its complement (100 − active), and both are always emitted (zeros included).
 */
@Component({
  selector: 'app-diagnosis-equalizer',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './diagnosis-equalizer.component.html',
})
export class DiagnosisEqualizerComponent {
  /** All diagnostic conditions to show a bar for. */
  readonly conditions = input<readonly string[]>([]);
  /** i18n key for the header (so the same equalizer serves diagnoses and nuclear activity). */
  readonly titleKey = input('diag.eqTitle');
  /** i18n key for the save button label. */
  readonly saveKey = input('diag.save');
  /** Single complementary bar: conditions[1] = 100 − conditions[0]. */
  readonly paired = input(false);
  /** Current per-condition fits (0..1); seeds the bars. */
  readonly initial = input<Record<string, number>>({});
  readonly busy = input(false);
  /** Emits the chosen fits (0..1) keyed by condition; zeros are omitted (kept in paired mode). */
  readonly save = output<Record<string, number>>();

  protected readonly expanded = signal(false);
  /** Editable percentages (0..100) keyed by condition. */
  private readonly vals = signal<Record<string, number>>({});

  // Re-seed the bars whenever the probe's stored diagnoses change.
  private readonly seedEffect = effect(() => {
    const seeded: Record<string, number> = {};
    for (const [key, value] of Object.entries(this.initial())) {
      seeded[key] = Math.round(value * 100);
    }
    this.vals.set(seeded);
  });

  /** How many conditions currently carry a non-zero value. */
  protected activeCount(): number {
    return Object.values(this.vals()).filter((v) => v > 0).length;
  }

  protected value(condition: string): number {
    return this.vals()[condition] ?? 0;
  }

  protected set(condition: string, event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    this.vals.update((m) => ({ ...m, [condition]: value }));
  }

  /** Paired mode: active% of the first condition (defaults to a balanced 50). */
  protected pairedActive(): number {
    const first = this.conditions()[0];
    return first ? (this.vals()[first] ?? 50) : 50;
  }

  protected pairedPassive(): number {
    return 100 - this.pairedActive();
  }

  protected setPaired(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    const first = this.conditions()[0];
    if (first) {
      this.vals.update((m) => ({ ...m, [first]: value }));
    }
  }

  protected toggle(): void {
    this.expanded.update((x) => !x);
  }

  protected emitSave(): void {
    const out: Record<string, number> = {};
    if (this.paired()) {
      const [a, b] = this.conditions();
      if (a) out[a] = this.pairedActive() / 100;
      if (b) out[b] = this.pairedPassive() / 100;
    } else {
      for (const condition of this.conditions()) {
        const value = this.value(condition);
        if (value > 0) {
          out[condition] = value / 100;
        }
      }
    }
    this.save.emit(out);
  }
}
