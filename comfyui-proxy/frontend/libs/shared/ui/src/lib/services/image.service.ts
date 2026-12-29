import { Injectable } from '@angular/core';

/**
 * @deprecated Only used by the legacy video generation page. Delete it with the other legacy
 * frontend code (TODO "Remove the deprecated legacy frontend code").
 */
@Injectable({ providedIn: 'root' })
export class ImageService {
    convertBase64ToBlob(base64String: string, contentType: string): Blob {
        const byteCharacters = atob(base64String);
        const byteArrays = [];

        for (let offset = 0; offset < byteCharacters.length; offset += 512) {
            const slice = byteCharacters.slice(offset, offset + 512);
            const byteNumbers = new Array(slice.length)
                .fill(0)
                .map((_, i) => slice.charCodeAt(i));
            byteArrays.push(new Uint8Array(byteNumbers));
        }

        return new Blob(byteArrays, { type: contentType });
    }

    convertBase64ToFile(
        base64String: string,
        fileName: string,
        contentType: string
    ): File {
        const blob = this.convertBase64ToBlob(base64String, contentType);
        return new File([blob], fileName, { type: contentType });
    }

    extractBase64Details(base64String: string): {
        contentType: string;
        base64Data: string;
    } {
        const matches = base64String.match(/^data:(.+?);base64,(.+)$/);

        if (matches) {
            // Extract content type and Base64 data
            return {
                contentType: matches[1], // e.g., "image/png"
                base64Data: matches[2], // Actual Base64 data
            };
        }

        // Fallback if no prefix is present
        return {
            contentType: '', // Default or unknown
            base64Data: base64String, // Assume the input is raw Base64 data
        };
    }
}
