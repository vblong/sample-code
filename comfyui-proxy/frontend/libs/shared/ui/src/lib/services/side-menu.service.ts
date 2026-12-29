import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { inject, Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class SideMenuService {
  breakpointObserver = inject(BreakpointObserver);

  isOpen = true;
  open$ = new BehaviorSubject<boolean>(true);
  toggle() {
    this.isOpen = !this.isOpen;
    this.open$.next(this.isOpen);
  }

  open() {
    this.isOpen = true;
    this.open$.next(this.isOpen);
  }

  close() {
    this.isOpen = false;
    this.open$.next(this.isOpen);
  }

  getState() {
    return this.open;
  }
}
