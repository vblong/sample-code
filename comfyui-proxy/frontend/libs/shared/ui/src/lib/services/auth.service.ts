import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { BehaviorSubject, lastValueFrom, map, tap } from 'rxjs';
import { SessionUserStore } from '../stores/session.store';

const TOKEN_KEY = 'vui.token';
const USER_KEY = 'vui.user';

@Injectable({
  providedIn: 'root',
})
export class AuthService {
  http = inject(HttpClient);
  sessionUserStore = inject(SessionUserStore);

  user$ = new BehaviorSubject<any>(null);

  getToken(): string | null {
    return localStorage.getItem(TOKEN_KEY);
  }

  isAuthenticated(): boolean {
    const token = this.getToken();
    // Optionally: Verify the token (e.g., check expiration)
    return !!token;
  }

  me() {
    return this.http.get('me', {}).pipe(
      map((me: any) => {
        if (me?.message?.includes('Invalid token')) return null;
        return me;
      }),
      tap((me: any) => {
        if (me) {
          localStorage.setItem(USER_KEY, JSON.stringify(me));
          this.sessionUserStore.updateUser({
            available_coins: me?.available_coins,
            email: me?.email,
            free_coins: me?.free_coins,
            isLoggedIn: true,
            token: this.getToken() ?? '',
            role: me?.role,
            lastFreeCoinsAdded: new Date(me?.lastFreeCoinsAdded ?? new Date()),
          });
        } else {
          localStorage.removeItem(TOKEN_KEY);
          localStorage.removeItem(USER_KEY);
          this.sessionUserStore.logoutSession();
        }
        this.user$.next(me);
      })
    );
  }

  claimFreeToken() {
    return lastValueFrom(
      this.http.get('get-free-tokens').pipe(
        tap(() => {
          this.sessionUserStore.updateFreeTokens();
        })
      )
    );
  }

  register(email: string, password: string) {
    return this.http.post('register', {
      email,
      password,
    });
  }

  login(email: string, password: string) {
    return this.http.post('login', { email, password }).pipe(
      tap((result: any) => {
        if (result?.token) {
          localStorage.setItem(TOKEN_KEY, result.token);
          this.sessionUserStore.updateAuthToken(result?.token);
          this.sessionUserStore.updateLoggedIn(true);
        }
      })
    );
  }

  logout(): void {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    this.user$.next(null);
    this.sessionUserStore.logoutSession();
  }

  onTokenExpired() {
    this.logout();
  }
}
