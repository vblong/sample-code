import { Component, inject, OnInit } from '@angular/core';
import {
  GenerateOrderStore,
  Option,
  OptionCatalog,
  SDModelService,
  SlideToggleComponent,
  VuiModule,
} from '@vui/ui';
import { OPTION_CATALOGS } from './option-catalogs';

/**
 * @deprecated Part of the legacy image generator page. Delete it with the other legacy frontend
 * code (TODO "Remove the deprecated legacy frontend code").
 */
@Component({
  selector: 'lib-generate-options',
  imports: [VuiModule, SlideToggleComponent],
  templateUrl: './generate-options.component.html',
  styleUrl: './generate-options.component.scss',
})
export class GenerateOptionsComponent implements OnInit {
  generateOrderStore = inject(GenerateOrderStore);
  sdModelService = inject(SDModelService);

  styles: any[] = [];
  selectedStyle = 0;

  OPTIONS: OptionCatalog[] = [];
  allCatalogSelected = true;
  numOfSelectedOptions = 0;
  selectedOptions = new Set<string>();
  expandedOptionCatalog = '';
  promptMode = false;
  prompt = '';
  negativePrompt = '';

  ngOnInit(): void {
    this.loadOptions();
    this.expandedOptionCatalog = this.OPTIONS[0]?.name;
    this.sdModelService
      .getAllStyles()
      .subscribe((models: { id: number; label: string }[]) => {
        this.styles = models;
        if (this.styles?.length) {
          this.selectedStyle = this?.styles?.[0]?.id;
          this.generateOrderStore.updateModel(this.selectedStyle);
        }
      });
  }

  get aCatalogFiltered() {
    return this.OPTIONS.some((e) => e.selected);
  }

  loadOptions() {
    const preselectedOptions = this.generateOrderStore.optionCatalogs();
    this.OPTIONS = OPTION_CATALOGS.map((oc: OptionCatalog) => {
      const currentPreselectedOption = preselectedOptions?.find(
        (po) => po.name === oc.name
      );
      return {
        ...oc,
        options: oc.options.map((option: Option) => {
          return {
            ...option,
            selected:
              currentPreselectedOption?.options?.find(
                (o) => o.name === option.name
              )?.selected ?? false,
          };
        }),
        selected: currentPreselectedOption?.selected ?? false,
      };
    });
    this.generateOrderStore.updateCharacters(
      JSON.parse(JSON.stringify(this.OPTIONS))
    );
  }

  selectedOptionsCount(catalog: string) {
    return (
      this.OPTIONS.find((e) => e.name === catalog)?.options.filter(
        (e: any) => e.selected
      )?.length ?? 0
    );
  }

  onResetCatalog() {
    this.OPTIONS.forEach((optionCatalog) => {
      optionCatalog.selected = false;
    });
  }

  onToggleCatalog(catalog: OptionCatalog) {
    this.allCatalogSelected = false;
    this.OPTIONS.forEach((optionCatalog) => {
      if (catalog.name === optionCatalog.name) {
        optionCatalog.selected = !optionCatalog.selected;
      } else {
        optionCatalog.selected = false;
      }
    });
    this.expandedOptionCatalog = catalog.name;
  }

  onToggleOption(catalog: OptionCatalog, option: Option) {
    this.OPTIONS.forEach((optionCatalog) => {
      if (catalog.name === optionCatalog.name) {
        optionCatalog.options.forEach((o: any) => {
          if (o.name === option.name) {
            o.selected = !o.selected;
          }
        });
      }
    });
    this.generateOrderStore.updateCharacters(
      JSON.parse(JSON.stringify(this.OPTIONS))
    );
  }

  onRandomize() {
    this.OPTIONS = OPTION_CATALOGS.map((oc: OptionCatalog) => {
      const low = 0;
      const high = oc.options.length;
      let selectedIndex = Math.round(Math.random() * (high - low) + low);
      if (oc.name === 'Clothing' || oc.name === 'Clothing modifiers')
        selectedIndex = -1;
      return {
        ...oc,
        options: oc.options.map((option: Option, index: number) => {
          return {
            ...option,
            selected: selectedIndex === index,
          };
        }),
      };
    });
    this.generateOrderStore.updateCharacters(
      JSON.parse(JSON.stringify(this.OPTIONS))
    );
  }

  onReset() {
    this.OPTIONS = OPTION_CATALOGS.map((oc: OptionCatalog) => {
      return {
        ...oc,
        options: oc.options.map((option: Option) => {
          return {
            ...option,
            selected: false,
          };
        }),
        selected: false,
      };
    });
    this.generateOrderStore.updateCharacters(
      JSON.parse(JSON.stringify(this.OPTIONS))
    );
  }

  onStyleChanged(event: any) {
    this.generateOrderStore.updateModel(event.value ?? 0);
  }

  onPromptChanged() {
    this.generateOrderStore.updatePrompts(this.prompt, this.negativePrompt);
  }
}
