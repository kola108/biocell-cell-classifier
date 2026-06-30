import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { ImageViewerComponent } from './image-viewer.component';
import { I18nStore } from '../../../core/i18n/i18n.store';

describe('ImageViewerComponent', () => {
  afterEach(() => {
    try {
      localStorage.removeItem('biocell.lang');
    } catch {
      /* ignore */
    }
  });
  function render(src: string | null): ComponentFixture<ImageViewerComponent> {
    const fixture = TestBed.createComponent(ImageViewerComponent);
    fixture.componentRef.setInput('src', src);
    fixture.detectChanges();
    return fixture;
  }

  const btn = (el: HTMLElement, label: string): HTMLButtonElement =>
    el.querySelector(`button[aria-label="${label}"]`) as HTMLButtonElement;

  it('renders nothing until src is set', () => {
    const el = render(null).nativeElement as HTMLElement;
    expect(el.querySelector('.viewer')).toBeNull();
  });

  it('shows good/bad mark buttons only when canMark, reflects the verdict, and emits on click', () => {
    expect((render('blob:img').nativeElement as HTMLElement).querySelector('.viewer__mark')).toBeNull();

    const fixture = render('blob:img');
    fixture.componentRef.setInput('canMark', true);
    fixture.componentRef.setInput('acceptable', false);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect((el.querySelector('.viewer__mark--bad') as HTMLElement).classList).toContain('is-on');
    let marked: boolean | undefined;
    fixture.componentInstance.mark.subscribe((v) => (marked = v));
    (el.querySelector('.viewer__mark--good') as HTMLButtonElement).click();
    expect(marked).toBe(true);
  });

  it('translates labels for the active language', () => {
    TestBed.inject(I18nStore).setLang('uk');
    const fixture = render('blob:img');
    fixture.componentRef.setInput('canMark', true);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect((el.querySelector('.viewer__mark--good') as HTMLElement).textContent?.trim()).toBe('Добре');
    expect(btn(el, 'Скинути масштаб')).toBeTruthy();
  });

  it('shows the image and starts at 100%', () => {
    const fixture = render('blob:img');
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.viewer img')?.getAttribute('src')).toBe('blob:img');
    expect(el.querySelector('.viewer__pct')?.textContent?.trim()).toBe('100%');
  });

  it('zooms in and out within bounds', () => {
    const fixture = render('blob:img');
    const el = fixture.nativeElement as HTMLElement;
    btn(el, 'Zoom in').click();
    fixture.detectChanges();
    expect(el.querySelector('.viewer__pct')?.textContent?.trim()).toBe('125%');

    btn(el, 'Reset zoom').click();
    fixture.detectChanges();
    expect(el.querySelector('.viewer__pct')?.textContent?.trim()).toBe('100%');

    // Zoom out clamps at the 25% minimum (4 steps from 100% would be 0%).
    for (let i = 0; i < 6; i++) {
      btn(el, 'Zoom out').click();
    }
    fixture.detectChanges();
    expect(el.querySelector('.viewer__pct')?.textContent?.trim()).toBe('25%');
    expect(btn(el, 'Zoom out').disabled).toBe(true);
  });

  it('emits closed only when the close button is clicked (not the backdrop)', () => {
    const fixture = render('blob:img');
    let closed = 0;
    fixture.componentInstance.closed.subscribe(() => (closed += 1));
    const el = fixture.nativeElement as HTMLElement;

    (el.querySelector('.viewer__backdrop') as HTMLElement).click();
    expect(closed).toBe(0); // backdrop must not close

    btn(el, 'Close').click();
    expect(closed).toBe(1);
  });

  it('closes on the Escape key when open, and does nothing when closed', () => {
    const open = render('blob:img');
    let closed = 0;
    open.componentInstance.closed.subscribe(() => (closed += 1));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(closed).toBe(1);

    const shut = render(null);
    let shutClosed = 0;
    shut.componentInstance.closed.subscribe(() => (shutClosed += 1));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(shutClosed).toBe(0);
  });

  it('zooms with the mouse wheel (up = in, down = out)', () => {
    const fixture = render('blob:img');
    const el = fixture.nativeElement as HTMLElement;
    const viewer = el.querySelector('.viewer') as HTMLElement;

    viewer.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(el.querySelector('.viewer__pct')?.textContent?.trim()).toBe('125%');

    viewer.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(el.querySelector('.viewer__pct')?.textContent?.trim()).toBe('100%');
  });

  it('adjusts brightness via the slider; reset and a new image return it to 100%', () => {
    const fixture = render('blob:a');
    const el = fixture.nativeElement as HTMLElement;
    const img = el.querySelector('.viewer img') as HTMLImageElement;
    const range = el.querySelector('.viewer__bright input[type="range"]') as HTMLInputElement;

    range.value = '2';
    range.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(img.style.filter).toContain('brightness(2)');
    expect(Array.from(el.querySelectorAll('.viewer__pct')).map((p) => p.textContent?.trim())[1]).toBe('200%');

    btn(el, 'Reset zoom').click(); // reset clears brightness too
    fixture.detectChanges();
    expect(img.style.filter).toContain('brightness(1)');

    range.value = '1.5';
    range.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    fixture.componentRef.setInput('src', 'blob:b');
    fixture.detectChanges();
    expect((el.querySelector('.viewer img') as HTMLImageElement).style.filter).toContain('brightness(1)');
  });

  it('resets zoom when a new image is opened', () => {
    const fixture = render('blob:a');
    const el = fixture.nativeElement as HTMLElement;
    btn(el, 'Zoom in').click();
    fixture.detectChanges();
    expect(el.querySelector('.viewer__pct')?.textContent?.trim()).toBe('125%');

    fixture.componentRef.setInput('src', 'blob:b');
    fixture.detectChanges();
    expect(el.querySelector('.viewer__pct')?.textContent?.trim()).toBe('100%');
  });
});
