import axios from "axios";
import { API } from "../../consts.js";
import { UserPost } from "../../models/UserPost.js";
import {
  createTxt2img,
  getLatestOrderByUserId,
} from "../../services/order_service.js";
import { Sequelize } from "sequelize";

export async function getRecentImages() {
  try {
    const response = await axios.get(API.CIVITAI.GetImages, {
      headers: {
        Authorization: `Bearer ${process.env.CIVITAI_API_KEY}`,
      },
      params: {
        sort: "Most Reactions",
        period: "Day",
      },
    });

    if (response?.status !== 200) return Promise.resolve(null);

    const data = response?.data ?? null;
    return Promise.resolve(data);
  } catch (err) {
    if (err.status !== 200) return Promise.resolve(null);
    return Promise.resolve(null);
  }
}

export async function crawlCivitAIImages() {
  const images = await getRecentImages();

  images.items.forEach(async (image) => {
    if (image?.type === "video" || !image?.meta) return;

    const newUserPost = {
      source_url: image?.url,
      url: "",
      hash: image?.hash,
      width: image?.width,
      height: image?.height,
      postId: image?.postId ?? 0,
      stats_cryCount: image?.stats?.cryCount ?? 0,
      stats_laughCount: image?.stats?.laughCount ?? 0,
      stats_likeCount: image?.stats?.likeCount ?? 0,
      stats_dislikeCount: image?.stats?.dislikeCount ?? 0,
      stats_heartCount: image?.stats?.heartCount ?? 0,
      stats_commentCount: image?.stats?.commentCount ?? 0,
      metadata_seed: image?.meta?.seed ?? -1,
      metadata_prompt: image?.meta?.prompt ?? "",
      metadata_negativePrompt: image?.meta?.negativePrompt ?? "",
      metadata_steps: image?.meta?.steps ?? 20,
      metadata_cfg: image?.meta?.cfgScale ?? 7,
      metadata_sampler: image?.meta?.sampler ?? "DPM++ 2M",
    };

    try {
      await UserPost.create(newUserPost);
      console.log("Create post for url", image.url);
    } catch (err) {
      console.log("Error while inserting UserPost", err?.name);
    }
  });
}

export async function convertCivitAIImagesIntoOrder() {
  try {
    const latestAdminOrder = await getLatestOrderByUserId(1);
    const thresholdMinutes = 15;
    if (latestAdminOrder) {
      if (
        isWithinMinutes(new Date(latestAdminOrder.createdAt), thresholdMinutes)
      ) {
        console.log(
          `Latest order is within ${thresholdMinutes} minutes. Skip converting`
        );
        return;
      }
    }

    const earliestImage = await UserPost.findOne({
      where: {
        [Sequelize.Op.or]: [{ url: "" }, { url: null }],
      },
      order: [["createdAt", "DESC"]],
    });

    if (!earliestImage) {
      console.log("Does not found an inserted Civit AI image");
      return;
    }

    if (
      !earliestImage?.dataValues?.metadata_prompt &&
      !earliestImage?.dataValues?.metadata_negativePrompt
    ) {
      console.log("The found image does not contain prompt or negative prompt");
      return;
    }
    earliestImage.url = "1";
    const newOrder = await createTxt2img(
      earliestImage?.dataValues?.metadata_prompt,
      earliestImage?.dataValues?.metadata_negativePrompt
    );
    if (!newOrder?.id) {
      console.log("Order creation from CIVIT AI image failed");
      return;
    }

    earliestImage.url = `${newOrder?.id}`;
    await earliestImage.save();
    console.log(
      `Order ${newOrder?.id} created from an civit AI image ${earliestImage.id}`
    );
  } catch (err) {
    console.log(
      "Error while trying to find a civit ai image and converting to an order",
      err?.name
    );
  }
}

function isWithinMinutes(date, thresholdMinutes) {
  const now = new Date();
  const diff = Math.abs(now - date); // difference in milliseconds
  return diff <= thresholdMinutes * 60 * 1000; // 10 minutes = 600,000 ms
}
