import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';

export interface EditOrderState {
  orderid: string | null;
  progress: number;
  progressTask: string;
}

const initialState: EditOrderState = {
  orderid: null,
  progress: 0,
  progressTask: '',
};

/**
 * @deprecated Only used by the legacy pages. Delete it with the other legacy frontend code
 * (TODO "Remove the deprecated legacy frontend code").
 */
export const EditOrderStore = signalStore(
  {
    providedIn: 'root',
  },
  withState(initialState),
  withMethods((store) => ({
    updateOrderId(orderId: string): void {
      patchState(store, (state) => ({
        ...state,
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
  }))
);
