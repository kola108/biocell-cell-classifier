import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { SettingsMenuComponent } from './shared/ui/settings-menu/settings-menu.component';
import { ThemeToggleContainer } from './features/theme/theme-toggle.container';
import { ConnectionContainer } from './features/connection/connection.container';
import { AccountContainer } from './features/auth/account.container';
import { UsersAdminContainer } from './features/users/users-admin.container';
import { LanguageSwitcherComponent } from './shared/ui/language-switcher/language-switcher.component';
import { TranslatePipe } from './core/i18n/translate.pipe';
import { AuthStore } from './core/data-access/auth/auth.store';
import { I18nStore } from './core/i18n/i18n.store';

@Component({
  selector: 'app-root',
  imports: [
    RouterOutlet,
    SettingsMenuComponent,
    ThemeToggleContainer,
    ConnectionContainer,
    AccountContainer,
    UsersAdminContainer,
    LanguageSwitcherComponent,
    TranslatePipe,
  ],
  templateUrl: './app.html',
  styleUrl: './app.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly auth = inject(AuthStore);
  protected readonly i18n = inject(I18nStore);
}
