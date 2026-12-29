import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FileService } from './file.service';
import { NotificationService } from './notification.service';

describe('FileService downloads', () => {
  let service: FileService;
  let http: HttpTestingController;
  let clicked: HTMLAnchorElement[];
  let createObjectUrl: jest.Mock;

  beforeEach(() => {
    clicked = [];
    jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push(this);
      });
    // jsdom does not implement these.
    createObjectUrl = jest.fn(() => 'blob:downloaded');
    URL.createObjectURL = createObjectUrl;
    URL.revokeObjectURL = jest.fn();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: NotificationService,
          useValue: { showHttpErrorResponse: jest.fn() },
        },
      ],
    });

    service = TestBed.inject(FileService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    jest.restoreAllMocks();
  });

  it('loads a storage image through the API and saves it as vui_image.jpg', async () => {
    const download = service.download(
      'https://vui-ai-storage.s3.eu-central-1.amazonaws.com/abc_output_image.jpg?X-Amz-Signature=1',
      'image',
    );

    const req = http.expectOne('v1/protected/uploads/abc_output_image.jpg');
    req.flush(new Blob(['image'], { type: 'image/jpeg' }));
    await download;

    expect(createObjectUrl).toHaveBeenCalled();
    expect(clicked).toHaveLength(1);
    expect(clicked[0].download).toBe('vui_image.jpg');
  });

  it('saves a storage video as vui_video.mp4', async () => {
    const download = service.download(
      'https://vui-ai-storage.s3.eu-central-1.amazonaws.com/abc_output_video.mp4?sig=1',
      'video',
    );

    http
      .expectOne('v1/protected/uploads/abc_output_video.mp4')
      .flush(new Blob(['video'], { type: 'video/mp4' }));
    await download;

    expect(clicked[0].download).toBe('vui_video.mp4');
  });

  it('saves local blob URLs directly without an API request', async () => {
    await service.download('blob:http://localhost:4200/1234', 'image');

    http.expectNone(() => true);
    expect(clicked).toHaveLength(1);
    expect(clicked[0].getAttribute('href')).toBe(
      'blob:http://localhost:4200/1234',
    );
    expect(clicked[0].download).toBe('vui_image.jpg');
  });
});
