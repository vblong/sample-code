import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { SystemStore } from '../stores/system.store';
import { tap } from 'rxjs';
import { SystemInfo } from '../models/system.model';

@Injectable({
  providedIn: 'root',
})
export class SystemService {
  private readonly systemStore = inject(SystemStore);
  private readonly http = inject(HttpClient);
  getProgress() {
    return this.http.get('a1111-progress');
  }

  getSystemInfo() {
    return this.http.get<SystemInfo>('system').pipe(
      tap((systemInfo: SystemInfo) => {
        this.systemStore.updateSystemInfo(systemInfo);
      })
    );
  }
}
