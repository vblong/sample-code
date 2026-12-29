import { computed } from '@angular/core';
import {
  patchState,
  signalStore,
  withComputed,
  withMethods,
  withState,
} from '@ngrx/signals';

export interface SessionUser {
  email: string;
  free_coins: number;
  available_coins: number;
  token: string;
  isLoggedIn: boolean;
  role: string;
  lastFreeCoinsAdded: Date | null;
}

type SessionUserState = {
  user: SessionUser;
};

const initialState: SessionUserState = {
  user: {
    available_coins: 0,
    email: '',
    free_coins: 0,
    token: '',
    isLoggedIn: false,
    role: '',
    lastFreeCoinsAdded: null,
  },
};

export const SessionUserStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withComputed(({ user }) => ({
    currentTokens: computed(() => {
      return {
        premiumTokens: user().available_coins,
        freeTokens: user().free_coins,
      };
    }),
  })),
  withMethods((store) => ({
    updateUser(user: SessionUser) {
      patchState(store, (state) => ({
        ...state,
        user: user,
      }));
    },
    updateAuthToken(token: string) {
      patchState(store, (state) => ({
        ...state,
        user: {
          ...state.user,
          token: token,
        },
      }));
    },
    updateLoggedIn(value: boolean) {
      patchState(store, (state) => ({
        ...state,
        user: {
          ...state.user,
          isLoggedIn: value,
        },
      }));
    },
    logoutSession() {
      patchState(store, (state) => ({
        ...initialState,
      }));
    },
    updateFreeTokens() {
      patchState(store, (state) => ({
        ...state,
        user: {
          ...state?.user,
          free_coins: 100,
        },
      }));
    },
  }))
);
