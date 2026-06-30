import { Component } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { SettingsMenuComponent } from './settings-menu.component';

@Component({
  imports: [SettingsMenuComponent],
  template: `<app-settings-menu><span class="marker">content</span></app-settings-menu>`,
})
class HostComponent {}

describe('SettingsMenuComponent', () => {
  function render(): { fixture: ComponentFixture<HostComponent>; el: HTMLElement } {
    TestBed.configureTestingModule({ imports: [HostComponent] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('hides projected content until the gear is clicked, and closes via the backdrop', () => {
    const { fixture, el } = render();
    const gear = el.querySelector('.icon-btn') as HTMLButtonElement;

    expect(el.querySelector('.marker')).toBeNull();
    expect(gear.getAttribute('aria-expanded')).toBe('false');

    gear.click();
    fixture.detectChanges();
    expect(el.querySelector('.marker')).toBeTruthy();
    expect(gear.getAttribute('aria-expanded')).toBe('true');

    (el.querySelector('.settings-backdrop') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(el.querySelector('.marker')).toBeNull();
  });
});
