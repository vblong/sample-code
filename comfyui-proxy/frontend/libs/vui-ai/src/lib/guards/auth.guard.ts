import { inject, Injectable } from '@angular/core';
import { CanActivate, Router } from '@angular/router';
import { AuthService, NotificationService } from '@vui/ui';
import { catchError, Observable, of } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class AuthGuard implements CanActivate {
  authService = inject(AuthService);
  notification = inject(NotificationService);
  router = inject(Router);

  canActivate(): boolean | Observable<boolean> {
    return this.authService.me().pipe(
      catchError((err: any) => {
        if (
          err?.error?.message === 'Invalid tokenTokenExpiredError: jwt expired'
        ) {
          this.authService.onTokenExpired();
        } else {
          this.authService.logout();
          this.notification.showHttpErrorResponse(err);
          this.router.navigate(['/login']);
        }

        return of(false);
      })
    );
  }
}
