import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { ConnectionFormComponent } from './connection-form.component';

describe('ConnectionFormComponent', () => {
  function create(): ComponentFixture<ConnectionFormComponent> {
    const fixture = TestBed.createComponent(ConnectionFormComponent);
    fixture.componentRef.setInput('apiBaseUrl', 'http://x/v1');
    fixture.detectChanges();
    return fixture;
  }

  it('emits baseUrlChange on input', () => {
    const fixture = create();
    let value = '';
    fixture.componentInstance.baseUrlChange.subscribe((v) => (value = v));
    const input: HTMLInputElement = fixture.nativeElement.querySelector('input[type="text"]');
    input.value = 'http://y/v1';
    input.dispatchEvent(new Event('input'));
    expect(value).toBe('http://y/v1');
  });

  it('emits check on click and renders status text', () => {
    const fixture = create();
    let checked = false;
    fixture.componentInstance.check.subscribe(() => (checked = true));
    fixture.nativeElement.querySelector('button').click();
    expect(checked).toBe(true);
    fixture.componentRef.setInput('statusText', 'Model loaded: yes');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Model loaded: yes');
  });
});
