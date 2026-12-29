import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { SystemInfo } from '../models/system.model';

const initialState: SystemInfo = {
  img2ImgCost: 0,
  txt2ImgCost: 0,
  generatedImagesEnabled: false,
  imageRetain: 0,
  customizationCostPremium: false,
  priceList: [],
  faceswapBasicCost: 0,
  faceswapPremium1024Cost: 0,
  faceswapPremium512Cost: 0,
  img2vid_cost: 0,
  videoEditPremiumCost: 0,
  videoEditStandardCost: 0,
  video480Cost: 0,
  video720Cost: 0,
  video5SecCost: 0,
  video10SecCost: 0,
  freeTokensAmount: 0,
  signupBonus: 0,
  paypalEnabled: false,
};

export const SystemStore = signalStore(
  { providedIn: 'root' },
  withState(initialState),
  withMethods((store) => ({
    updateSystemInfo(value: SystemInfo): void {
      patchState(store, () => value);
    },
  }))
);
