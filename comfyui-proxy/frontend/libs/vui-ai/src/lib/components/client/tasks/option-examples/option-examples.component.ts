import { Component, computed, inject, input, output } from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { PublicTask, TaskOption } from '@vui/ui';
import { optionChoices, OptionChoice, optionValueKey } from '../../../option-pictures';
import { TaskMediaComponent } from '../../../task-media/task-media.component';
import { ImagePreviewData, ImagePreviewDialogComponent } from './image-preview.dialog';

/**
 * An info button next to an option. It opens a popover with the example picture of every value
 * of the option; a value without a picture gets a placeholder. Tapping a picture chooses the
 * value and closes the popover. A long list scrolls inside the popover.
 */
@Component({
  selector: 'lib-option-examples',
  imports: [MatMenuModule, MatButtonModule, MatIconModule, TaskMediaComponent],
  templateUrl: './option-examples.component.html',
  styleUrl: './option-examples.component.scss',
})
export class OptionExamplesComponent {
  private readonly dialog = inject(MatDialog);

  option = input.required<TaskOption>();
  images = input<PublicTask['optionImages']>(undefined);
  kinds = input<PublicTask['optionMediaKinds']>(undefined);
  /** The value the user has chosen now. */
  selected = input<unknown>(undefined);
  disabled = input(false);
  picked = output<OptionChoice['value']>();

  choices = computed(() =>
    optionChoices(
      this.option(),
      this.images()?.[this.option().name],
      this.kinds()?.[this.option().name]
    )
  );
  /** Without a single picture there is nothing to show, so there is no button either. */
  hasPictures = computed(() => this.choices().some((c) => c.picture));

  isSelected(choice: OptionChoice) {
    return optionValueKey(this.option().type, this.selected()) === choice.key;
  }

  /** Shows the picture large, over the popover. The click stays here, so the popover stays open and nothing is chosen. */
  enlarge(choice: OptionChoice, event: Event) {
    event.stopPropagation();
    if (!choice.picture) return;
    this.dialog.open<ImagePreviewDialogComponent, ImagePreviewData>(ImagePreviewDialogComponent, {
      data: { src: choice.picture, kind: choice.kind, alt: `${this.option().label}: ${choice.label}` },
      panelClass: 'image-preview-panel',
      maxWidth: '95vw',
      autoFocus: false,
    });
  }
}
