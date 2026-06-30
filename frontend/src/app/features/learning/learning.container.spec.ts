import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { signal } from '@angular/core';
import { LearningContainer } from './learning.container';
import { AlbumStore } from '../../core/data-access/album/album.store';
import type { DiagnosisLearningClass, LearningClass } from '../../core/data-access/album/album.store';

const CLASSES: LearningClass[] = [
  {
    label: '200x · Good images',
    magnification: '200x',
    acceptable: true,
    images: [{ testId: 't1', imageId: 'i1', url: 'blob:1', owner: 'mama', title: 'A' }],
  },
  { label: '200x · Bad images', magnification: '200x', acceptable: false, images: [] },
];

const DX: DiagnosisLearningClass[] = [
  { condition: 'Liver diseases', images: [{ testId: 't1', imageId: 'i1', url: 'blob:1', owner: 'mama', title: 'A' }] },
];

function setup(over: { learning?: LearningClass[]; diagnosis?: DiagnosisLearningClass[] } = {}): {
  fixture: ComponentFixture<LearningContainer>;
  album: any;
} {
  const album = {
    learning: signal<LearningClass[]>(over.learning ?? CLASSES),
    diagnosisLearning: signal<DiagnosisLearningClass[]>(over.diagnosis ?? DX),
    isLoadingLearning: signal(false),
    loadLearning: vi.fn(() => Promise.resolve()),
    clearLearning: vi.fn(),
  };
  TestBed.configureTestingModule({ providers: [{ provide: AlbumStore, useValue: album }] });
  const fixture = TestBed.createComponent(LearningContainer);
  fixture.detectChanges();
  return { fixture, album };
}

describe('LearningContainer', () => {
  it('loads the learning data on init', () => {
    expect(setup().album.loadLearning).toHaveBeenCalled();
  });

  it('renders verification folders and a diagnosis folder (translated condition)', () => {
    const el = setup().fixture.nativeElement as HTMLElement;
    const heads = Array.from(el.querySelectorAll('.learn-class__head')).map((h) => h.textContent);
    expect(heads.some((h) => h?.includes('200x · Good images') && h?.includes('(1)'))).toBe(true);
    expect(heads.some((h) => h?.includes('Liver diseases'))).toBe(true); // diagnosis group, translated (en)
    expect(el.querySelectorAll('.learn-thumb').length).toBe(2); // 1 verification + 1 diagnosis
  });

  it('shows an empty hint when nothing has been taught', () => {
    const el = setup({ learning: [], diagnosis: [] }).fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Nothing taught yet.');
  });

  it('opens the viewer when a thumbnail is clicked', () => {
    const fixture = setup().fixture;
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.viewer')).toBeNull();
    (el.querySelector('.learn-thumb') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.viewer')).toBeTruthy();
  });

  it('clears learning on destroy', () => {
    const { fixture, album } = setup();
    fixture.destroy();
    expect(album.clearLearning).toHaveBeenCalled();
  });
});
