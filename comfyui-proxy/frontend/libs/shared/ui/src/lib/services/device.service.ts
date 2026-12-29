// src/app/services/device.service.ts
import { Injectable } from '@angular/core';
import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';
import { Observable } from 'rxjs';
import { map, shareReplay } from 'rxjs/operators';

/**
 * @deprecated Only used by the legacy pages. Delete it with the other legacy frontend code
 * (TODO "Remove the deprecated legacy frontend code").
 */
@Injectable({
    providedIn: 'root',
})
export class DeviceService {
    isMobile$: Observable<boolean>;

    constructor(private readonly breakpointObserver: BreakpointObserver) {
        this.isMobile$ = this.breakpointObserver
            .observe([Breakpoints.Handset])
            .pipe(
                map((result) => result.matches),
                shareReplay(1) // ensures shared subscription
            );
    }
}
