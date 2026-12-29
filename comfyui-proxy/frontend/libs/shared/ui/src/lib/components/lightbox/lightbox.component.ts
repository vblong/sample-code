import {
  Component,
  DestroyRef,
  EventEmitter,
  inject,
  Input,
  OnInit,
  Output,
} from '@angular/core';
import { VuiModule } from '../../modules/vui.module';
import { LightboxService } from '../../services/light-box.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  selector: 'vui-light-box',
  standalone: true,
  imports: [VuiModule],
  templateUrl: './lightbox.component.html',
  styleUrl: './lightbox.component.scss',
})
export class LightBoxComponent implements OnInit {
  private readonly lightBoxService = inject(LightboxService);
  private readonly destroyRef = inject(DestroyRef);

  @Input() imageSrc: string | null = null; // Image URL
  @Input() isOpen = false; // Lightbox visibility
  @Output() close = new EventEmitter<void>(); // Event to notify parent component

  public ngOnInit(): void {
    this.lightBoxService.isOpen
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((isOpen: boolean) => {
        this.isOpen = isOpen;
        this.imageSrc = this.lightBoxService.imageUrl;
      });
  }

  closeLightbox(): void {
    this.close.emit(); // Notify parent to close the lightbox
    this.lightBoxService.close();
  }
}
