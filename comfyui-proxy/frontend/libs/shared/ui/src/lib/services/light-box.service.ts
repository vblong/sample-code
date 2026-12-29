import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class LightboxService {
    isOpen = new BehaviorSubject(false);
    imageUrl!: string;
    showImage(url: string) {
        if (url.length) {
            this.imageUrl = url;
            this.isOpen.next(true);
        }
    }

    close() {
        this.isOpen.next(false);
    }
}
