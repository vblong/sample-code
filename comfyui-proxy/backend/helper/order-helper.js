import { pool } from "../db/db.js";
export async function changeJobStatus(orderId, newStatus) {
  try {
    // Query to update the 'status' column
    const query = "UPDATE orders SET status = ? WHERE id = ?";
    const [result] = await pool.execute(query, [newStatus, orderId]);

    console.log(`Rows affected: ${result.affectedRows}`);
    return result.affectedRows > 0;
  } catch (error) {
    console.error("Error updating order status:", error.message);
    throw error;
  }
}

export async function declineJob(orderId, reason = "") {
  try {
    const [jobs] = await pool.execute(
      `
      SELECT * FROM orders WHERE id = ?  
    `,
      [orderId]
    );

    if (jobs?.length === 0) {
      console.error(`Can't decline job ${orderId}, order not found`);
      return;
    }

    const job = jobs[0];
    const options = JSON.parse(job.options);
    // Query to update the 'status' column
    const newOptions = {
      ...options,
      declineReason:
        reason ?? "An error occured, your tokens are returned back to you",
    };
    const [result] = await pool.execute(
      `
      UPDATE orders SET status = 'decline', options = ? WHERE id = ?
    `,
      [JSON.stringify(newOptions), orderId]
    );

    console.log(`Rows affected: ${result.affectedRows}`);
    return result.affectedRows > 0;
  } catch (error) {
    console.error("Error updating order status:", error.message);
    throw error;
  }
}
