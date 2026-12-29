import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { OptionCatalog } from '../models/option.model';

export interface GenerateOrderState {
  optionCatalogs: OptionCatalog[];
  orderId: string | null;
  progress: number;
  progressTask: string;
  model: number;
  prompt: string;
  negativePrompt: string;
}

const initialState: GenerateOrderState = {
  optionCatalogs: [],
  orderId: null,
  progress: 0,
  progressTask: '',
  model: 0,
  prompt: '',
  negativePrompt: '',
};

/**
 * @deprecated Only used by the legacy image generator page. Delete it with the other legacy
 * frontend code (TODO "Remove the deprecated legacy frontend code").
 */
export const GenerateOrderStore = signalStore(
  {
    providedIn: 'root',
  },
  withState(initialState),
  withMethods((store) => ({
    updateCharacters(optionCatalogs: OptionCatalog[]): void {
      patchState(store, (state) => ({
        ...state,
        optionCatalogs: optionCatalogs,
      }));
    },
    updateOrderId(orderId: string): void {
      patchState(store, () => ({
        orderId: orderId,
      }));
    },
    updateOrderProgress(progress: number) {
      patchState(store, () => ({
        progress: progress,
      }));
    },
    updateOrderProgressTask(progressTask: string) {
      patchState(store, () => ({
        progressTask: progressTask,
      }));
    },
    updateModel(model: number) {
      patchState(store, () => ({
        model: model,
      }));
    },
    updatePrompt(prompt: string) {
      patchState(store, () => ({
        prompt: prompt,
      }));
    },
    updateNegativePrompt(negativePrompt: string) {
      patchState(store, () => ({
        negativePrompt: negativePrompt,
      }));
    },
    updatePrompts(prompt: string, negativePrompt: string) {
      patchState(store, () => ({
        prompt: prompt,
        negativePrompt: negativePrompt,
      }));
    },
  }))
);
