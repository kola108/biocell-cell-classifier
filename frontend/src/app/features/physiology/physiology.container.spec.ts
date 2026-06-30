import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { PhysiologyContainer } from './physiology.container';
import { PhysiologyStore } from '../../core/data-access/physiology/physiology.store';

function fakeStore(): Record<string, unknown> {
  return {
    edges: signal([{ from: 'Liver diseases', to: 'Pancreatic diseases', weight: 0.5 }]),
    isLoading: signal(false),
    isSaving: signal(false),
    error: signal<string | null>(null),
    message: signal<string | null>(null),
    count: signal(1),
    load: vi.fn(() => Promise.resolve()),
    save: vi.fn(() => Promise.resolve(true)),
  };
}

function setup(): { store: ReturnType<typeof fakeStore>; inst: any } {
  const store = fakeStore();
  TestBed.configureTestingModule({ providers: [{ provide: PhysiologyStore, useValue: store }] });
  const fixture = TestBed.createComponent(PhysiologyContainer);
  fixture.detectChanges(); // ngOnInit → load + seed
  return { store, inst: fixture.componentInstance as any };
}

describe('PhysiologyContainer', () => {
  it('loads on init and seeds rows from the store edges', () => {
    const { store, inst } = setup();
    expect((store['load'] as ReturnType<typeof vi.fn>)).toHaveBeenCalled();
    expect(inst.rows().length).toBe(1);
    expect(inst.pct(0.5)).toBe(50);
  });

  it('adds, edits and saves rows (dedup, drop self/zero)', () => {
    const { store, inst } = setup();
    inst.addRow();
    inst.setFrom(1, { target: { value: 'Breast diseases' } });
    inst.setTo(1, { target: { value: 'Reproductive system diseases' } });
    inst.setWeight(1, { target: { value: '70' } });
    expect(inst.rows()[1].weight).toBe(0.7);
    inst.save();
    const saved = (store['save'] as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(saved.length).toBe(2);
  });

  it('drops a self-edge on save', () => {
    const { store, inst } = setup();
    inst.addRow();
    inst.setTo(1, { target: { value: inst.rows()[1].from } }); // from === to
    inst.save();
    const saved = (store['save'] as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(saved.length).toBe(1); // self-edge removed
  });

  it('removes a row and resets from the store', () => {
    const { inst } = setup();
    inst.addRow();
    expect(inst.rows().length).toBe(2);
    inst.removeRow(1);
    expect(inst.rows().length).toBe(1);
    inst.addRow();
    inst.reset();
    expect(inst.rows().length).toBe(1);
  });
});
