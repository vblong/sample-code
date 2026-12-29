import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  Resolve,
  RouterStateSnapshot,
} from '@angular/router';
import { SystemService, SystemStore } from '@vui/ui';

@Injectable({
  providedIn: 'root',
})
export class SystemResolver implements Resolve<any> {
  systemStore = inject(SystemStore);
  systemService = inject(SystemService);

  http = inject(HttpClient);

  resolve(route: ActivatedRouteSnapshot, state: RouterStateSnapshot) {
    this.systemService.getSystemInfo().subscribe();
  }
}
