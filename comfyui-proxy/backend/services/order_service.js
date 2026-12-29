import { v4 as uuidv4 } from "uuid";
import { pool } from "../db/db.js";
import { getRandomModel } from "./sdmodel_service.js";

export async function createTxt2img(prompt, negative_prompt, modelId) {
  try {
    const id = uuidv4();
    const options = {
      prompt: prompt,
      negative_prompt: negative_prompt,
      model: modelId,
    };

    if (!modelId) {
      const sdmodel = await getRandomModel();
      if (!sdmodel) delete options["model"];
      else options.model = sdmodel.id;
    }

    await pool.execute(
      `INSERT INTO orders
      (id, userId, status, width, height, options, imageUrl, type, privacy) VALUES
      (?,  ?,      'open', ?,     ?,      ?,       NULL,     'txt2img', 'public')`,
      [id, 1, 1024, 1024, JSON.stringify(options)]
    );

    return Promise.resolve({ id: id });
  } catch (error) {
    return Promise.reject(new Error(error));
  }
}

export async function getLatestOrderByUserId(userId) {
  try {
    const [orders] = await pool.execute(
      `SELECT * FROM orders WHERE userId = ? ORDER BY createdAT DESC`,
      [userId]
    );
    if (!orders.length) return Promise.resolve(null);
    return Promise.resolve(orders[0]);
  } catch (err) {
    return Promise.reject(new Error(err));
  }
}
