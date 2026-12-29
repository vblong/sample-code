import { pool } from "../db/db.js";

export async function getAllModels() {
  try {
    const [models] = await pool.execute(`SELECT * FROM model`);
    return models;
  } catch (err) {
    throw new Error(err);
  }
}

export async function getModelByName(name) {
  try {
    const [models] = await pool.execute(`SELECT * FROM model WHERE name = ?`, [
      name,
    ]);
    if (!models.length) return Promise.resolve(null);
    return Promise.resolve(models[0]);
  } catch (err) {
    return Promise.reject(new Error(err));
  }
}

export async function getRandomModel() {
  try {
    const allModels = await getAllModels();
    return Promise.resolve(
      allModels[Math.floor(Math.random() * allModels.length)],
    );
  } catch (err) {
    return Promise.reject(new Error(err));
  }
}
