import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { ConnectionContainer } from './connection.container';
import { ConfigStore } from '../../core/data-access/config/config.store';
import { ModelStore } from '../../core/data-access/model/model.store';

type ModelStatus = 'idle' | 'loading' | 'ready' | 'error';

describe('ConnectionContainer', () => {
  function setup(initialStatus: ModelStatus = 'ready') {
    const status = signal<ModelStatus>(initialStatus);
    const error = signal<string | null>(null);
    const config = { apiBaseUrl: signal('http://x/v1'), apiKey: signal(''), setBaseUrl: vi.fn(), setApiKey: vi.fn() };
    const model = {
      status,
      classes: signal<string[]>(['a', 'b']),
      modelLoaded: signal(true),
      diagnosisClasses: signal<string[]>(['Healthy']),
      diagnosisLoaded: signal(true),
      error,
      refreshStatus: vi.fn(),
      save: vi.fn(),
    };
    TestBed.configureTestingModule({
      providers: [
        { provide: ConfigStore, useValue: config },
        { provide: ModelStore, useValue: model },
      ],
    });
    const fixture = TestBed.createComponent(ConnectionContainer);
    fixture.detectChanges();
    return { fixture, config, model, status, error };
  }

  it('renders the ready status with classes', () => {
    const { fixture } = setup('ready');
    expect(fixture.nativeElement.textContent).toContain('Verification model: yes');
    expect(fixture.nativeElement.textContent).toContain('a, b');
    expect(fixture.nativeElement.textContent).toContain('Diagnosis model: yes');
  });

  it('reflects loading, error, and idle states', () => {
    const { fixture, status, error } = setup('loading');
    expect(fixture.nativeElement.textContent).toContain('Checking');
    status.set('error');
    error.set('oops');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('oops');
    status.set('idle');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.status')).toBeNull();
  });

  it('wires check → refreshStatus and input → setBaseUrl', () => {
    const { fixture, config, model } = setup('idle');
    fixture.nativeElement.querySelector('button').click();
    expect(model.refreshStatus).toHaveBeenCalled();
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input[type="text"]');
    input.value = 'http://z';
    input.dispatchEvent(new Event('input'));
    expect(config.setBaseUrl).toHaveBeenCalledWith('http://z');
  });
});
