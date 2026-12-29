import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { lastValueFrom } from 'rxjs';
import { Order, OrderType } from '../models/order.model';
import { ImageService } from './image.service';

/**
 * @deprecated Only used by the legacy video generation page. Delete it with the other legacy
 * frontend code (TODO "Remove the deprecated legacy frontend code").
 */
@Injectable({ providedIn: 'root' })
export class VideoGenerationService {
    private readonly http = inject(HttpClient);
    private readonly imageService = inject(ImageService);

    // Video style edit
    editStyle(
        image: string,
        width: number,
        height: number,
        model = 0
    ): Promise<Order> {
        const formData = new FormData();
        const imageDetails = this.imageService.extractBase64Details(image);
        const contentType = imageDetails.contentType || 'image/png';
        const inputImageFile = this.imageService.convertBase64ToFile(
            imageDetails.base64Data,
            'input_image.png',
            contentType
        );

        formData.append('input_image', inputImageFile);
        formData.append('width', width.toString());
        formData.append('height', height.toString());
        formData.append('options', JSON.stringify({ model }));
        return lastValueFrom(
            this.http.post<Order>(`order/img2vid/edit/standard`, formData)
        );
    }

    createImageToVideoOrder(
        image: string,
        width: number,
        height: number,
        type: OrderType,
        mode: string,
        model = 0,
        highQuality = false
    ): Promise<Order> {
        const formData = new FormData();
        const imageDetails = this.imageService.extractBase64Details(image);
        const contentType = imageDetails.contentType || 'image/png';
        const inputImageFile = this.imageService.convertBase64ToFile(
            imageDetails.base64Data,
            'input_image.png',
            contentType
        );

        const options = {
            model,
            highQuality,
            mode,
        };
        formData.append('input_image', inputImageFile);
        formData.append('width', width.toString());
        formData.append('height', height.toString());
        formData.append('type', type);
        formData.append('options', JSON.stringify(options));
        return lastValueFrom(this.http.post<Order>(`order/img2vid`, formData));
    }
}
