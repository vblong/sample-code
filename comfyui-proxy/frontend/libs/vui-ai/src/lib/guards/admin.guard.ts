import { inject, Injectable } from '@angular/core';
import { CanActivate, Router } from '@angular/router';
import { AuthService } from '@vui/ui';
import { catchError, Observable, of, tap } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class AdminGuard implements CanActivate {
  authService = inject(AuthService);
  router = inject(Router);

  canActivate(): boolean | Observable<boolean> {
    return this.authService.me().pipe(
      tap((result) => {
        if (result?.role !== 'admin') {
          this.router.navigate(['/home']);
          return of(false);
        }
        return of(true);
      }),
      catchError((err: any) => {
        this.authService.logout();
        this.router.navigate(['/login']);
        return of(false);
      })
    );
  }
}
