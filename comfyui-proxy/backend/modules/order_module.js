import { pool } from "../db/db.js";

export async function validateOrder(id) {
  try {
    const [rows] = await pool.execute("SELECT * FROM orders WHERE id = ?", [
      id,
    ]);
    if (rows?.length) return true;
    return false;
  } catch (err) {
    throw new Error(err);
  }
}
