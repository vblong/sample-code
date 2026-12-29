import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { CustomizationStore } from '../stores/customizations.store';
import { lastValueFrom } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class OrderService {
  http = inject(HttpClient);
  customizationStore = inject(CustomizationStore);
  // options: { finetune: number; characters: string[] } = {
  //   finetune: 0.5,
  //   characters: [],
  // };

  // updateOptions(options: { finetune: number; characters: string[] }) {
  //   this.options = options;
  // }

  // getOptions() {
  //   return this.options;
  // }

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

  // Image edit (premium)
  createOrder(
    inputImage: string,
    maskImage: string,
    width: number,
    height: number,
    sam = false,
    model = 0
  ) {
    let result = this.extractBase64Details(inputImage);
    let contentType = result.contentType || 'image/png'; // Default to 'image/png' if content type is missing
    const inputImageData = result.base64Data;
    const inputImagefile = this.convertBase64ToFile(
      inputImageData,
      'input_image.png',
      contentType
    );

    result = this.extractBase64Details(maskImage);
    contentType = result.contentType || 'image/png';
    const maskImageData = result.base64Data;
    const maskImageFile = this.convertBase64ToFile(
      maskImageData,
      'mask_image.png',
      contentType
    );

    const formData = new FormData();
    formData.append('input_image', inputImagefile);
    formData.append('mask_image', maskImageFile);
    formData.append('width', width.toString());
    formData.append('height', height.toString());
    formData.append(
      'options',
      JSON.stringify({
        finetune: this.customizationStore.finetune(),
        characters: this.customizationStore
          .options()
          .filter((e) => e.selected)
          .map((e) => e.name),
        sam: sam ? 'open' : 'noneed',
        model: model,
        prompt: this.customizationStore.prompt() ?? '',
        negative_prompt: this.customizationStore.negativePrompt() ?? '',
      })
    );
    return this.http.post('order-create', formData);
  }

  // Image edit (free)
  editFree(
    inputImage: string,
    maskImage: string,
    width: number,
    height: number,
    sam = false
  ) {
    let result = this.extractBase64Details(inputImage);
    let contentType = result.contentType || 'image/png'; // Default to 'image/png' if content type is missing
    const inputImageData = result.base64Data;
    const inputImagefile = this.convertBase64ToFile(
      inputImageData,
      'input_image.png',
      contentType
    );

    result = this.extractBase64Details(maskImage);
    contentType = result.contentType || 'image/png';
    const maskImageData = result.base64Data;
    const maskImageFile = this.convertBase64ToFile(
      maskImageData,
      'mask_image.png',
      contentType
    );

    const formData = new FormData();
    formData.append('input_image', inputImagefile);
    formData.append('mask_image', maskImageFile);
    formData.append('width', width.toString());
    formData.append('height', height.toString());
    formData.append(
      'options',
      JSON.stringify({
        finetune: this.customizationStore.finetune(),
        characters: [],
        sam: sam ? 'open' : 'noneed',
      })
    );
    return this.http.post('edit-free', formData);
  }

  // Image edit (preview)
  editPreview(
    inputImage: string,
    maskImage: string,
    width: number,
    height: number,
    sam = false
  ) {
    let result = this.extractBase64Details(inputImage);
    let contentType = result.contentType || 'image/png'; // Default to 'image/png' if content type is missing
    const inputImageData = result.base64Data;
    const inputImagefile = this.convertBase64ToFile(
      inputImageData,
      'input_image.png',
      contentType
    );

    result = this.extractBase64Details(maskImage);
    contentType = result.contentType || 'image/png';
    const maskImageData = result.base64Data;
    const maskImageFile = this.convertBase64ToFile(
      maskImageData,
      'mask_image.png',
      contentType
    );

    const formData = new FormData();
    formData.append('input_image', inputImagefile);
    formData.append('mask_image', maskImageFile);
    formData.append('width', width.toString());
    formData.append('height', height.toString());
    formData.append(
      'options',
      JSON.stringify({
        finetune: this.customizationStore.finetune(),
        characters: [],
        sam: sam ? 'open' : 'noneed',
      })
    );
    return this.http.post('edit-preview', formData);
  }

  myOrders(page = 1) {
    const payload = {
      query: {
        page: page,
        limit: 10,
      },
    };
    return this.http.post('my-orders', payload);
  }

  allOrders(pageIndex = 1, pageSize = 10) {
    return this.http.post('get-all-orders', { pageIndex, pageSize });
  }

  getOrders(ids: string[]) {
    return this.http.post('get-orders', { ids });
  }

  getOrderPresignedUrl(orderId: string): Promise<{ url: string }> {
    return lastValueFrom(
      this.http.get<{ url: string }>(`order/${orderId}/output`)
    );
  }
}
