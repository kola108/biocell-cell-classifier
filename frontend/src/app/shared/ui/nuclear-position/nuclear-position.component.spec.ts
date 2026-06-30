import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { NuclearPositionComponent } from './nuclear-position.component';

describe('NuclearPositionComponent', () => {
  function render(frames = ['a', 'b', 'c', 'd']): { fixture: ComponentFixture<NuclearPositionComponent>; inst: any } {
    const fixture = TestBed.createComponent(NuclearPositionComponent);
    fixture.componentRef.setInput('frames', frames);
    fixture.detectChanges();
    return { fixture, inst: fixture.componentInstance as any };
  }

  it('shows the first frame and navigates with prev/next (clamped)', () => {
    const { fixture, inst } = render();
    const el = fixture.nativeElement as HTMLElement;
    expect((el.querySelector('.slides__stage img') as HTMLImageElement).getAttribute('src')).toBe('a');
    inst.prev(); // clamped at 0
    expect(inst.index()).toBe(0);
    inst.next();
    inst.next();
    expect(inst.index()).toBe(2);
  });

  it('scrubs to a frame', () => {
    const { inst } = render();
    inst.onScrub({ target: { value: '3' } } as unknown as Event);
    expect(inst.index()).toBe(3);
  });

  it('Save is disabled until both positions are marked, then emits the indices', () => {
    const { inst } = render();
    let saved: { left: number; right: number } | undefined;
    inst.save.subscribe((v: { left: number; right: number }) => (saved = v));

    inst.next(); // index 1
    inst.markLeft();
    inst.onSave(); // only left marked → no emit
    expect(saved).toBeUndefined();

    inst.next();
    inst.next(); // index 3
    inst.markRight();
    expect(inst.canSave()).toBe(true);
    inst.onSave();
    expect(saved).toEqual({ left: 1, right: 3 });
  });

  it('emits closed on close', () => {
    const { inst } = render();
    let closed = 0;
    inst.closed.subscribe(() => (closed += 1));
    inst.close();
    expect(closed).toBe(1);
  });
});
