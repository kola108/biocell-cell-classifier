import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { AlbumGroupsComponent, type DateGroup } from './album-groups.component';

const GROUPS: DateGroup[] = [
  { key: '2026-06-20', date: '2026-06-20', owner: null, label: '20.06.2026', count: 3 },
  { key: '2026-06-19', date: '2026-06-19', owner: null, label: '19.06.2026', count: 1 },
];

describe('AlbumGroupsComponent', () => {
  function render(groups: DateGroup[]): ComponentFixture<AlbumGroupsComponent> {
    const fixture = TestBed.createComponent(AlbumGroupsComponent);
    fixture.componentRef.setInput('groups', groups);
    fixture.detectChanges();
    return fixture;
  }

  it('renders a card per group with label and pluralized count', () => {
    const el = render(GROUPS).nativeElement as HTMLElement;
    const cards = el.querySelectorAll('.date-card');
    expect(cards.length).toBe(2);
    expect(cards[0]?.textContent).toContain('20.06.2026');
    expect(cards[0]?.textContent).toContain('3 probes');
    expect(cards[1]?.textContent).toContain('1 probe');
  });

  it('emits open with the clicked group', () => {
    const fixture = render(GROUPS);
    let opened: DateGroup | undefined;
    fixture.componentInstance.open.subscribe((g) => (opened = g));
    (fixture.nativeElement.querySelector('.date-card') as HTMLButtonElement).click();
    expect(opened?.key).toBe('2026-06-20');
  });

  it('shows only the Add card when there are no groups', () => {
    const el = render([]).nativeElement as HTMLElement;
    expect(el.querySelector('.date-card')).toBeNull();
    expect(el.querySelector('.add-card')).toBeTruthy();
  });

  it('emits add when the Add card is clicked', () => {
    const fixture = render(GROUPS);
    let added = 0;
    fixture.componentInstance.add.subscribe(() => (added += 1));
    (fixture.nativeElement.querySelector('.add-card') as HTMLButtonElement).click();
    expect(added).toBe(1);
  });
});
