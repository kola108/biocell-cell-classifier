import { ChangeDetectionStrategy, Component, effect, inject, signal, type OnInit } from '@angular/core';
import { PhysiologyStore } from '../../core/data-access/physiology/physiology.store';
import { CONDITIONS, type PhysiologyEdge } from '../../core/http/api.types';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

/**
 * Admin-only editor for the global physiology dependencies (condition → condition
 * weights) that influence report classification. A grid of directed weighted edges:
 * add / edit (From, To, weight %) / remove, then Save. Users never see this tab.
 */
@Component({
  selector: 'app-physiology-container',
  imports: [TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './physiology.container.html',
})
export class PhysiologyContainer implements OnInit {
  protected readonly store = inject(PhysiologyStore);
  /** Selectable conditions (Healthy is never a dependency endpoint). */
  protected readonly conditions = CONDITIONS.filter((c) => c !== 'Healthy');

  /** Local editable copy (weights kept as 0..1; shown as %). */
  protected readonly rows = signal<PhysiologyEdge[]>([]);

  private readonly seed = effect(() => this.rows.set(this.store.edges().map((e) => ({ ...e }))));

  ngOnInit(): void {
    void this.store.load();
  }

  protected setFrom(i: number, e: Event): void {
    const from = (e.target as HTMLSelectElement).value;
    this.rows.update((list) => list.map((r, idx) => (idx === i ? { ...r, from } : r)));
  }

  protected setTo(i: number, e: Event): void {
    const to = (e.target as HTMLSelectElement).value;
    this.rows.update((list) => list.map((r, idx) => (idx === i ? { ...r, to } : r)));
  }

  protected setWeight(i: number, e: Event): void {
    const pct = Math.max(0, Math.min(100, Math.round(Number((e.target as HTMLInputElement).value))));
    this.rows.update((list) => list.map((r, idx) => (idx === i ? { ...r, weight: pct / 100 } : r)));
  }

  protected pct(weight: number): number {
    return Math.round(weight * 100);
  }

  protected addRow(): void {
    const from = this.conditions[0]!;
    const to = this.conditions[1] ?? this.conditions[0]!;
    this.rows.update((list) => [...list, { from, to, weight: 0.4 }]);
  }

  protected removeRow(i: number): void {
    this.rows.update((list) => list.filter((_, idx) => idx !== i));
  }

  protected reset(): void {
    this.rows.set(this.store.edges().map((e) => ({ ...e })));
  }

  protected save(): void {
    // Keep valid, non-self, deduped edges with weight > 0 (mirrors the server).
    const seen = new Set<string>();
    const clean = this.rows().filter((r) => {
      if (r.from === r.to || r.weight <= 0) return false;
      const key = `${r.from}→${r.to}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    void this.store.save(clean);
  }
}
