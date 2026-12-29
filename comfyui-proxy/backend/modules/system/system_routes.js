import express from "express";
import { CONSTS } from "../../consts.js";
import { getA1111Progress } from "../../helper/worker.js";
import { authenticateToken } from "../../helper/authentication.js";
import { PricingService } from "../../src/modules/pricing/pricing.service.js";
import { paypalConfigured } from "../../src/modules/payments/paypal.client.js";

export const router = express.Router();
const pricing = new PricingService();

// My Orders Route
router.get("/a1111-progress", authenticateToken, async (req, res) => {
  const progress = await getA1111Progress();
  res.status(200).json(progress ?? { message: "Cant get progress" });
});

router.get("/helloworld", async (req, res) => {
  res.status(200).send("hello wordlddldldlldld");
});

router.get(
  "/system",
  authenticateToken,
  // authorizeRoles(["admin", "user", "moderator"]), // TODO
  async (req, res) => {
    const [priceList, settings] = await Promise.all([
      pricing.computeSystemPriceList(),
      pricing.getSettings(),
    ]);

    const systemInfo = {
      txt2ImgCost: CONSTS.TXT2IMG_COST,
      img2ImgCost: CONSTS.IMG2IMG_COST,
      faceswapBasicCost: CONSTS.FACESWAP_IMG_BASIC_COST,
      faceswapPremium512Cost: CONSTS.FACESWAP_IMG_PREMIUM_COST,
      faceswapPremium1024Cost: CONSTS.FACESWAP_IMG_PREMIUM_1024_COST,
      img2vid_cost: CONSTS.IMG2IMG_COST,
      videoEditStandardCost: CONSTS.COST.VIDEO.TASK.EDIT_STANDARD,
      videoEditPremiumCost: CONSTS.COST.VIDEO.TASK.EDIT_ADVANCED,
      video720Cost: CONSTS.COST.VIDEO.OPTION.QUALITY_720,
      video480Cost: CONSTS.COST.VIDEO.OPTION.QUALITY_480,
      video5SecCost: CONSTS.COST.VIDEO.OPTION.DURATION_5_SEC,
      video10SecCost: CONSTS.COST.VIDEO.OPTION.DURATION_10_SEC,
      generatedImagesEnabled: true,
      imageRetain: 86400 * 7,
      priceList: priceList,
      customizationCostPremium: true,
      // Both are settings an admin can change, so the pages never hardcode them.
      freeTokensAmount: settings.free_tokens_amount,
      signupBonus: settings.signup_bonus,
      // False when PAYPAL_CLIENT_ID / PAYPAL_SECRET are missing from .env.
      paypalEnabled: paypalConfigured(),
    };
    res.status(200).json(systemInfo);
  },
);
