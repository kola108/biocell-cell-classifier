import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { signal } from '@angular/core';
import { CytomorphologyContainer } from './cytomorphology.container';
import { CytomorphologyStore, type CytomorphologyParamView } from '../../core/data-access/cytomorphology/cytomorphology.store';

function fakeStore(): Record<string, unknown> {
  return {
    params: signal<CytomorphologyParamView[]>([
      { id: 'p1', name: 'Oval nuclear form', description: 'Smooth, symmetric outline.', createdAt: '2026-06-26T00:00:00.000Z', url: 'blob:x' },
    ]),
    isLoading: signal(false),
    isSaving: signal(false),
    error: signal<string | null>(null),
    count: signal(1),
    load: vi.fn(() => Promise.resolve()),
    add: vi.fn(() => Promise.resolve(true)),
    update: vi.fn(() => Promise.resolve(true)),
    remove: vi.fn(() => Promise.resolve()),
  };
}

function setup(): { fixture: ComponentFixture<CytomorphologyContainer>; store: ReturnType<typeof fakeStore>; inst: any } {
  const store = fakeStore();
  TestBed.configureTestingModule({ providers: [{ provide: CytomorphologyStore, useValue: store }] });
  const fixture = TestBed.createComponent(CytomorphologyContainer);
  fixture.detectChanges();
  return { fixture, store, inst: fixture.componentInstance as any };
}

describe('CytomorphologyContainer', () => {
  beforeEach(() => {
    (URL as any).createObjectURL = vi.fn(() => 'blob:preview');
    (URL as any).revokeObjectURL = vi.fn();
  });

  it('loads params on init', () => {
    const { store } = setup();
    expect((store['load'] as ReturnType<typeof vi.fn>)).toHaveBeenCalled();
  });

  it('canSubmit requires a name + a file when adding, but only a name when editing', () => {
    const { inst } = setup();
    expect(inst.canSubmit()).toBe(false);
    inst.name.set('Oval');
    expect(inst.canSubmit()).toBe(false); // adding: still needs a file
    inst.file.set(new File(['x'], 'a.png', { type: 'image/png' }));
    expect(inst.canSubmit()).toBe(true);

    inst.editingId.set('p1');
    inst.file.set(null);
    expect(inst.canSubmit()).toBe(true); // editing: no file required
  });

  it('onNameChange, onDescriptionChange and onFileChange update the form signals from the DOM event', () => {
    const { inst } = setup();
    inst.onNameChange({ target: { value: 'Oval nuclear form' } } as unknown as Event);
    expect(inst.name()).toBe('Oval nuclear form');

    inst.onDescriptionChange({ target: { value: 'Smooth, symmetric outline.' } } as unknown as Event);
    expect(inst.description()).toBe('Smooth, symmetric outline.');

    const file = new File(['x'], 'a.png', { type: 'image/png' });
    inst.onFileChange({ target: { files: [file] } } as unknown as Event);
    expect(inst.file()).toBe(file);
    expect(inst.previewUrl()).toBe('blob:preview');

    inst.onFileChange({ target: { files: [] } } as unknown as Event);
    expect(inst.file()).toBeNull();
    expect(inst.previewUrl()).toBeNull();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
  });

  it('submit() adds the trimmed name + description + file, then resets the form (incl. preview) on success', async () => {
    const { store, inst } = setup();
    inst.name.set('  Oval nuclear form  ');
    inst.description.set('  Smooth, symmetric outline.  ');
    const file = new File(['x'], 'a.png', { type: 'image/png' });
    inst.onFileChange({ target: { files: [file] } } as unknown as Event);
    const fakeInput = { value: 'a.png' } as HTMLInputElement;
    await inst.submit(fakeInput);
    expect((store['add'] as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith('Oval nuclear form', 'Smooth, symmetric outline.', file);
    expect(inst.name()).toBe('');
    expect(inst.description()).toBe('');
    expect(inst.file()).toBeNull();
    expect(inst.previewUrl()).toBeNull();
    expect(fakeInput.value).toBe('');
  });

  it('submit() is a no-op without a name, or without a file while adding', async () => {
    const { store, inst } = setup();
    await inst.submit({ value: '' } as HTMLInputElement);
    expect((store['add'] as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();

    inst.name.set('Oval');
    await inst.submit({ value: '' } as HTMLInputElement);
    expect((store['add'] as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
  });

  it('submit() leaves the form untouched when the store reports failure', async () => {
    const store = fakeStore();
    store['add'] = vi.fn(() => Promise.resolve(false));
    TestBed.configureTestingModule({ providers: [{ provide: CytomorphologyStore, useValue: store }] });
    const fixture = TestBed.createComponent(CytomorphologyContainer);
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    inst.name.set('Oval');
    inst.file.set(new File(['x'], 'a.png', { type: 'image/png' }));
    const fakeInput = { value: 'a.png' } as HTMLInputElement;
    await inst.submit(fakeInput);
    expect(inst.name()).toBe('Oval');
    expect(fakeInput.value).toBe('a.png');
  });

  it('startEdit seeds the form from the param and shows its current image', () => {
    const { store, inst } = setup();
    const param = (store['params' as keyof typeof store] as ReturnType<typeof signal<CytomorphologyParamView[]>>)()[0]!;
    inst.startEdit(param);
    expect(inst.editingId()).toBe('p1');
    expect(inst.name()).toBe('Oval nuclear form');
    expect(inst.description()).toBe('Smooth, symmetric outline.');
    expect(inst.editingCurrentUrl()).toBe('blob:x');
    expect(inst.file()).toBeNull();
  });

  it('cancelEdit resets the form back to the add state', () => {
    const { store, inst } = setup();
    const param = (store['params' as keyof typeof store] as ReturnType<typeof signal<CytomorphologyParamView[]>>)()[0]!;
    inst.startEdit(param);
    const fakeInput = { value: 'x.png' } as HTMLInputElement;
    inst.cancelEdit(fakeInput);
    expect(inst.editingId()).toBeNull();
    expect(inst.editingCurrentUrl()).toBeNull();
    expect(inst.name()).toBe('');
    expect(inst.description()).toBe('');
    expect(fakeInput.value).toBe('');
  });

  it('submit() while editing calls update with only the changed image, then exits edit mode on success', async () => {
    const { store, inst } = setup();
    const param = (store['params' as keyof typeof store] as ReturnType<typeof signal<CytomorphologyParamView[]>>)()[0]!;
    inst.startEdit(param);
    inst.name.set('Round nuclear form');
    const fakeInput = { value: '' } as HTMLInputElement;
    await inst.submit(fakeInput);
    expect((store['update'] as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith('p1', { name: 'Round nuclear form', description: 'Smooth, symmetric outline.' });
    expect(inst.editingId()).toBeNull();
  });

  it('submit() while editing includes a replacement image when one is chosen', async () => {
    const { store, inst } = setup();
    const param = (store['params' as keyof typeof store] as ReturnType<typeof signal<CytomorphologyParamView[]>>)()[0]!;
    inst.startEdit(param);
    const file = new File(['x'], 'new.png', { type: 'image/png' });
    inst.onFileChange({ target: { files: [file] } } as unknown as Event);
    const fakeInput = { value: 'new.png' } as HTMLInputElement;
    await inst.submit(fakeInput);
    expect((store['update'] as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith('p1', {
      name: 'Oval nuclear form',
      description: 'Smooth, symmetric outline.',
      image: file,
    });
  });

  it('submit() while editing does not require a file and stays in edit mode on failure', async () => {
    const store = fakeStore();
    store['update'] = vi.fn(() => Promise.resolve(false));
    TestBed.configureTestingModule({ providers: [{ provide: CytomorphologyStore, useValue: store }] });
    const fixture = TestBed.createComponent(CytomorphologyContainer);
    fixture.detectChanges();
    const inst = fixture.componentInstance as any;
    const param = (store['params' as keyof typeof store] as ReturnType<typeof signal<CytomorphologyParamView[]>>)()[0]!;
    inst.startEdit(param);
    await inst.submit({ value: '' } as HTMLInputElement);
    expect((store['update'] as ReturnType<typeof vi.fn>)).toHaveBeenCalled();
    expect(inst.editingId()).toBe('p1');
  });

  it('deleteMessage is empty when there is no pending delete', () => {
    const { inst } = setup();
    expect(inst.deleteMessage()).toBe('');
  });

  it('askDelete + confirmDelete removes the parameter', async () => {
    const { store, inst } = setup();
    const param = store['params' as keyof typeof store] as ReturnType<typeof signal<CytomorphologyParamView[]>>;
    inst.askDelete(param()[0]);
    expect(inst.pendingDelete()).toEqual(param()[0]);
    expect(inst.deleteMessage()).toContain('Oval nuclear form');
    await inst.confirmDelete();
    expect((store['remove'] as ReturnType<typeof vi.fn>)).toHaveBeenCalledWith('p1');
    expect(inst.pendingDelete()).toBeNull();
  });

  it('confirmDelete is a no-op when there is no pending delete', async () => {
    const { store, inst } = setup();
    await inst.confirmDelete();
    expect((store['remove'] as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
  });

  it('cancelling a pending delete clears it without removing', () => {
    const { store, inst } = setup();
    inst.pendingDelete.set({ id: 'p1', name: 'x', description: '', createdAt: '', url: null });
    inst.pendingDelete.set(null);
    expect((store['remove'] as ReturnType<typeof vi.fn>)).not.toHaveBeenCalled();
  });
});
