import express from "express";

export const router = express.Router();

// Get latest kol
router.get("/kol-recent", async (req, res) => {
  try {
    const [results] = await pool.query(
      "SELECT * FROM kol ORDER BY updatedAt ASC"
    );
    res.json(results);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/kol/:id", async (req, res) => {
  try {
    const { id, pageSize, pageIndex } = req.params;
    const offset = (pageIndex - 1) * pageSize;
    const [results] = await pool.query(
      "SELECT * FROM kol WHERE id = ? LIMIT ? OFFSET ?",
      [id, pageSize, offset]
    );
    if (results.length === 0)
      return res.status(404).json({ message: "Kol not found" });
    res.json(results[0]);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});
