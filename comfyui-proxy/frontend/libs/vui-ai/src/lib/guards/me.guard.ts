import { inject, Injectable } from '@angular/core';
import { CanActivate } from '@angular/router';
import { AuthService } from '@vui/ui';
import { catchError, map, Observable, of } from 'rxjs';

/**
 * For pages that work with or without a login (the task list): a logged in user is loaded into
 * the session, so the header shows the tokens, and a visitor is let through. A login that no
 * longer holds is dropped, so the page shows the visitor's view and not a half logged in one.
 */
@Injectable({
  providedIn: 'root',
})
export class MeGuard implements CanActivate {
  authService = inject(AuthService);

  canActivate(): boolean | Observable<boolean> {
    // Nothing to load without a token: no request for a plain visitor.
    if (!this.authService.isAuthenticated()) return true;

    return this.authService.me().pipe(
      map(() => true),
      catchError((err: { status?: number }) => {
        if (err?.status === 401 || err?.status === 403) {
          this.authService.logout();
        }
        return of(true);
      })
    );
  }
}
