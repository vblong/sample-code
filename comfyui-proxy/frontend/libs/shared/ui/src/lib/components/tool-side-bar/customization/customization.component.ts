import {
  Component,
  effect,
  EventEmitter,
  inject,
  OnInit,
  Output,
} from '@angular/core';
import { VuiModule } from '../../../modules/vui.module';
import { OrderService } from '../../../services/order.service';
import { CustomizationStore } from '../../../stores/customizations.store';
import { SessionUserStore } from '../../../stores/session.store';
import { SystemStore } from '../../../stores/system.store';
import { SDModelService } from '../../../services/sd-model.service';
import { EditTask } from '@vui/ui';

export interface EditGenerator {
  label: string;
  value: number;
  width: number;
  height: number;
  tokenType: 'free' | 'premium';
  tokenCost: number;
  editType: EditTask;
}

/**
 * @deprecated The customization panel of the side bar never opens (nothing sets
 * `showCustomization`) and belongs to the legacy flows. Delete it, its store and the panel markup
 * of the side bar with the other legacy frontend code (TODO "Remove the deprecated legacy
 * frontend code").
 */
@Component({
  selector: 'vui-customization',
  standalone: true,
  imports: [VuiModule],
  templateUrl: './customization.component.html',
  styleUrl: './customization.component.scss',
})
export class CustomizationComponent implements OnInit {
  EditTask = EditTask;
  orderService = inject(OrderService);
  customizationStore = inject(CustomizationStore);
  sessionUserStore = inject(SessionUserStore);
  systemStore = inject(SystemStore);
  sdModelService = inject(SDModelService);
  promptMode = false;
  prompt = '';
  negativePrompt = '';

  fineTuningWeight = this.customizationStore.finetune();
  @Output() brushSizeChanged: EventEmitter<number> = new EventEmitter();

  optionsDisabled = false;
  brushSize = 10;
  brushSizeInput = this.brushSize;
  generatorList: EditGenerator[] = [
    {
      label: 'Standard (free)',
      width: 512,
      height: 512,
      tokenCost: 0,
      value: 0,
      tokenType: 'free',
      editType: EditTask.FREE,
    },
    {
      label: 'Preview (free)',
      width: 512,
      height: 512,
      tokenCost: 0,
      value: 1,
      tokenType: 'free',
      editType: EditTask.PREVIEW,
    },
    {
      label: 'HD (premium)',
      width: 512,
      height: 512,
      tokenCost: 0,
      value: 2,
      tokenType: 'premium',
      editType: EditTask.PREMIUM,
    },
  ];
  selectedGeneratorIndex = 0;
  selectedGeneratorManual = false;

  styles: any[] = [];
  selectedStyle = 0;

  constructor() {
    effect(() => {
      const available_coins = this.sessionUserStore.user.available_coins();
      const imgcost = this.systemStore.img2ImgCost();
      this.optionsDisabled = available_coins < imgcost;

      this.brushSize = this.customizationStore.brushSize();
      this.brushSizeInput = this.brushSize;

      this.generatorList[0] = {
        ...this.generatorList[0],
        tokenCost: this.systemStore.img2ImgCost(),
      };
      this.generatorList[1] = {
        ...this.generatorList[1],
        tokenCost: this.systemStore.img2ImgCost(),
      };
      this.generatorList[2] = {
        ...this.generatorList[2],
        tokenCost: this.systemStore.img2ImgCost(),
      };

      if (
        this.sessionUserStore.user.available_coins() >=
          this.systemStore.img2ImgCost() &&
        !this.selectedGeneratorManual
      ) {
        this.selectedGeneratorIndex = 2;
      } else {
        this.selectedGeneratorIndex = 1;
      }
      this.customizationStore.updateGenerator(
        this.generatorList[this.selectedGeneratorIndex]
      );
    });
  }

  ngOnInit(): void {
    this.sdModelService
      .getAllStyles()
      .subscribe((models: { id: number; label: string }[]) => {
        this.styles = models;
        if (this.styles?.length) {
          this.selectedStyle = this?.styles?.[0]?.id;
          this.customizationStore.updateModel(this.selectedStyle);
        }
      });
  }
  onFinetuningChanged() {
    this.customizationStore.updateFinetune(this.fineTuningWeight);
  }

  onToggle(id: number) {
    this.customizationStore.toggleOption(id);
  }

  onRemove(id: number) {
    this.customizationStore.deselectOptions(id);
  }

  formatLabel(value: number): string {
    if (value >= 1000) {
      return Math.round(value / 1000) + 'k';
    }

    return `${value}`;
  }

  onBrushSizeChanged() {
    this.customizationStore.updateBrushSize(this.brushSizeInput);
  }

  onGeneratorSelected(selected: any) {
    this.selectedGeneratorManual = true;
    this.selectedGeneratorIndex = selected.value;
    this.customizationStore.updateGenerator(
      this.generatorList[this.selectedGeneratorIndex]
    );
  }

  onStyleChanged(event: any) {
    this.customizationStore.updateModel(event.value ?? 0);
  }

  onPromptModeChanged() {
    if (!this.promptMode) {
      this.prompt = '';
      this.negativePrompt = '';
      this.onPromptChanged();
    }
  }

  onPromptChanged() {
    this.customizationStore.updatePrompts(this.prompt, this.negativePrompt);
  }
}
