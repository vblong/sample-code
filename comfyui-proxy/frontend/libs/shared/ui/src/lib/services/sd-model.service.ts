import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';

/**
 * @deprecated Only used by the legacy SD model and generator pages. Delete it with the other
 * legacy frontend code (TODO "Remove the deprecated legacy frontend code").
 */
@Injectable({
  providedIn: 'root',
})
export class SDModelService {
  http = inject(HttpClient);
  getAll() {
    return this.http.get<any[]>('models');
  }

  getAllStyles() {
    return this.http.get<{ id: number; label: string }[]>('styles');
  }

  create(formValue: any) {
    return this.http.post('models', formValue);
  }

  update(formValue: any) {
    return this.http.put(`models/${formValue?.id}`, formValue);
  }
  delete(id: number) {
    return this.http.delete(`models/${id}`);
  }
}
