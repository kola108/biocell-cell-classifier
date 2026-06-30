import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { Router } from '@angular/router';
import { AccountContainer } from './account.container';
import { AuthStore } from '../../core/data-access/auth/auth.store';

describe('AccountContainer', () => {
  it('shows the user and logs out + routes to /login on click', () => {
    const auth = {
      user: signal({ username: 'mama', role: 'user', credits: 200 }),
      role: signal('user'),
      credits: signal(200),
      isAdmin: signal(false),
      logout: vi.fn(),
    };
    const router = { navigateByUrl: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        { provide: AuthStore, useValue: auth },
        { provide: Router, useValue: router },
      ],
    });
    const fixture = TestBed.createComponent(AccountContainer);
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('mama');
    expect(fixture.nativeElement.textContent).toContain('200 credits');
    fixture.nativeElement.querySelector('button').click();
    expect(auth.logout).toHaveBeenCalled();
    expect(router.navigateByUrl).toHaveBeenCalledWith('/login');
  });
});
