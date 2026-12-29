import { PriceBundle } from './price-bundle.model';

export interface SystemInfo {
  txt2ImgCost: number;
  img2ImgCost: number;
  generatedImagesEnabled: boolean;
  imageRetain: number;
  priceList: PriceBundle[];
  customizationCostPremium: boolean;
  faceswapBasicCost: number;
  faceswapPremium512Cost: number;
  faceswapPremium1024Cost: number;
  img2vid_cost: number;
  videoEditStandardCost: number;
  videoEditPremiumCost: number;
  video720Cost: number;
  video480Cost: number;
  video5SecCost: number;
  video10SecCost: number;
  /** The daily free-token refill, from `app_settings`. */
  freeTokensAmount: number;
  /** The tokens a new account starts with, from `app_settings`. */
  signupBonus: number;
  /** False when the backend has no PayPal credentials, so checkout cannot work. */
  paypalEnabled: boolean;
}
