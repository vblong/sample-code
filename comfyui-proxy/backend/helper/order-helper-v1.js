import { pool } from "../db/db.js";
export async function removeSAMFromOptions(orderId) {
  try {
    const [orders] = await pool.execute(`SELECT * FROM orders WHERE id = ?`, [
      orderId,
    ]);
    if (orders?.length === 0) {
      return;
    }
    let { options } = orders[0];
    options = JSON.parse(options);
    if ("sam" in options) delete options["sam"];

    const [result] = await pool.execute(
      `
        UPDATE orders SET options = ? WHERE id = ?  
      `,
      [JSON.stringify(options), orderId]
    );

    console.log(`Rows affected: ${result.affectedRows}`);
    return result.affectedRows > 0;
  } catch (error) {
    console.error("Error updating order status:", error.message);
    throw error;
  }
}

export async function updateOptions(orderId, options) {
  try {
    const [result] = await pool.execute(
      `
        UPDATE orders SET options = ? WHERE id = ?  
      `,
      [JSON.stringify(options), orderId]
    );

    console.log(`Rows affected: ${result.affectedRows}`);
    return result.affectedRows > 0;
  } catch (error) {
    console.error("Error updating order options:", error.message);
    throw error;
  }
}

export async function updateProgress(order, progress) {
  try {
    const currentOptions = JSON.parse(order?.options);
    const newOptionsStr = JSON.stringify({
      ...currentOptions,
      progress: progress,
    });
    const [result] = await pool.execute(
      `UPDATE orders SET options = ? WHERE id = ?`,
      [newOptionsStr, order?.id]
    );
    console.log(`Rows affected: ${result.affectedRows}`);
    return result.affectedRows > 0;
  } catch (error) {
    console.error("Error updating order progress:", error.message);
    throw error;
  }
}
