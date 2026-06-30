import type { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { guestGuard } from './core/auth/guest.guard';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/login.container').then((m) => m.LoginContainer),
  },
  {
    path: 'album',
    canActivate: [authGuard],
    loadComponent: () => import('./features/main/main.container').then((m) => m.MainContainer),
  },
  { path: '', pathMatch: 'full', redirectTo: 'album' },
  { path: '**', redirectTo: 'album' },
];
