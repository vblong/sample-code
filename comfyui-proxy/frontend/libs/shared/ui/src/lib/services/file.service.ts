import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { lastValueFrom } from 'rxjs';
import { NotificationService } from './notification.service';

@Injectable({
  providedIn: 'root',
})
export class FileService {
  private readonly noti = inject(NotificationService);
  private readonly http = inject(HttpClient);

  async downloadFromUrl(url: string, fileName: string) {
    try {
      // The `download` attribute is ignored for cross-origin URLs, so the
      // browser would open the media in a new tab instead of saving it.
      const blob = await this.getBlob(url);
      if (!blob) {
        this.saveLink(url, fileName);
        return;
      }

      const objectUrl = URL.createObjectURL(blob);
      this.saveLink(objectUrl, fileName);

      // Give the browser a moment to start the download before revoking.
      setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    } catch (err: any) {
      this.noti.showHttpErrorResponse(err);
    }
  }

  /**
   * The storage bucket does not send CORS headers, so its files cannot be read
   * with fetch. They are loaded through the app's own API instead, which
   * streams them from the bucket. Returns null for URLs that can be saved
   * directly (same-origin or blob/data URLs).
   */
  private async getBlob(url: string): Promise<Blob | null> {
    const key = this.storageKey(url);
    if (key) {
      return lastValueFrom(
        this.http.get(`v1/protected/uploads/${encodeURIComponent(key)}`, {
          responseType: 'blob',
        }),
      );
    }

    const parsed = new URL(url, window.location.href);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    if (parsed.origin === window.location.origin) {
      return null;
    }

    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to download file (${response.status})`);
    }
    return response.blob();
  }

  /** The object key of a storage URL, or null when the URL points elsewhere. */
  private storageKey(url: string): string | null {
    try {
      const parsed = new URL(url, window.location.href);
      if (!parsed.hostname.includes('vui-ai-storage.s3')) return null;

      const key = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
      return key || null;
    } catch {
      return null;
    }
  }

  private saveLink(href: string, fileName: string) {
    const a = document.createElement('a');
    a.href = href;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  downloadImageFromBase64(base64: string, fileName = 'image.png') {
    const byteCharacters = atob(base64); // Decode base64
    const byteNumbers = new Array(byteCharacters.length)
      .fill(0)
      .map((_, i) => byteCharacters.charCodeAt(i));
    const byteArray = new Uint8Array(byteNumbers);
    const blob = new Blob([byteArray], { type: 'image/png' }); // Adjust MIME type as needed

    // Create a link element
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob); // Create a URL for the Blob
    link.download = fileName; // Set the file name for download
    document.body.appendChild(link);
    link.click(); // Trigger the download
    document.body.removeChild(link); // Clean up
  }

  // Convert Base64 to Blob
  base64ToBlob(base64: string) {
    const byteCharacters = atob(base64);
    const byteArrays = [];

    for (let offset = 0; offset < byteCharacters.length; offset += 512) {
      const slice = byteCharacters.slice(offset, offset + 512);
      const byteNumbers = new Array(slice.length);

      for (let i = 0; i < slice.length; i++) {
        byteNumbers[i] = slice.charCodeAt(i);
      }

      const byteArray = new Uint8Array(byteNumbers);
      byteArrays.push(byteArray);
    }

    const blob = new Blob(byteArrays, { type: 'image/jpeg' });
    return URL.createObjectURL(blob);
  }

  download(url: string, type: 'image' | 'video') {
    return type === 'image' ? this.downloadImage(url) : this.downloadVideo(url);
  }

  downloadImage(url: string) {
    return this.downloadFromUrl(url, 'vui_image.jpg');
  }

  downloadVideo(url: string) {
    return this.downloadFromUrl(url, 'vui_video.mp4');
  }
}
