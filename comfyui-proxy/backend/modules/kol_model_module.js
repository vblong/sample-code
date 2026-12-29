import { pool } from "../db/db.js";

export async function validateKolModelId(id) {
  try {
    const [rows] = await pool.execute("SELECT * FROM kol_model WHERE id = ?", [
      id,
    ]);
    if (rows?.length) return true;
    return false;
  } catch (err) {
    throw new Error(err);
  }
}
