import express from "express";
import {
  authenticateToken,
  authorizeRoles,
} from "../../helper/authentication.js";
import { v4 as uuidv4 } from "uuid";
import { pool } from "../../db/db.js";
import {
  validateAllowedValues,
  validateNumber,
  validateSortDir,
  validateString,
} from "../../helper/route_helper.js";
import { error } from "../../helper/httpErrorHelper.js";

export const router = express.Router();

// Get recent
router.get(
  "/kol-post-recent",
  // authenticateToken,
  // authorizeRoles(["admin"]),
  async (req, res) => {
    try {
      //   validateNumber(pageIndex, "pageIndex");
      //   validateNumber(pageSize, "pageSize");
      //   validateSortDir(sortDirection);
      //   validateAllowedValues(sortBy, [
      //     "name",
      //     "num_contents",
      //     "num_likes",
      //     "num_views",
      //     "createdAt",
      //     "updatedAt",
      //     "createdBy",
      //   ]);

      //   TODO filter
      const offset = (pageIndex - 1) * pageSize;
      const sql = `SELECT * FROM kol_model  ORDER BY ${sortBy} ${sortDirection} LIMIT ${pageSize} OFFSET ${offset}`;
      const [rows] = await pool.execute(sql);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

router.get("/feed", async (req, res) => {
  const { pageIndex, pageSize, sortBy, sortDirection } = req.query;
  try {
    validateNumber(pageIndex, "pageIndex");
    validateNumber(pageSize, "pageSize");
    validateNumber(pageIndex, "pageIndex");
    validateNumber(pageSize, "pageSize");
    validateSortDir(sortDirection);
    validateAllowedValues(sortBy, [
      "name",
      "num_contents",
      "num_likes",
      "num_views",
      "createdAt",
      "updatedAt",
      "createdBy",
    ]);
    const offset = (pageIndex - 1) * pageSize;
    // Get recent updated kols
    let [kols] = await pool.execute(
      `SELECT * FROM kol_model ORDER BY updatedAt DESC LIMIT ${pageSize} OFFSET ${offset}`
    );

    // Get most recent post of each kol
    kols = await Promise.all(
      kols.map(async (kol) => {
        let [posts] = await pool.execute(
          `SELECT * FROM kol_post WHERE kol_id = ${kol.id} ORDER BY updatedAt DESC LIMIT 1`
        );
        posts = await Promise.all(
          posts.map(async (post) => {
            const [contents] = await pool.execute(
              `SELECT * FROM kol_post_content WHERE kol_post_id = ${post.id} ORDER BY updatedAt DESC LIMIT 3`
            );
            return { ...post, content: contents };
          })
        );
        return {
          ...kol,
          posts: posts,
        };
      })
    );

    res.json(kols);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get("/kol-posts", async (req, res) => {
  const { kolId, pageIndex, pageSize, sortBy, sortDirection } = req.query;
  try {
    validateNumber(kolId, "kolId");
    validateNumber(pageIndex, "pageIndex");
    validateNumber(pageSize, "pageSize");
    validateNumber(pageIndex, "pageIndex");
    validateNumber(pageSize, "pageSize");
    validateSortDir(sortDirection);
    validateAllowedValues(sortBy, [
      "name",
      "num_contents",
      "num_likes",
      "num_views",
      "createdAt",
      "updatedAt",
      "createdBy",
    ]);
    // Get kol recent updated kols
    let [kols] = await pool.execute(
      `SELECT * FROM kol_model WHERE id = ${kolId}`
    );

    if (kolId < 0) {
      res.status(400).json(error("kolId is negative"));
      return;
    }

    const offset = (pageIndex - 1) * pageSize;

    kols = await Promise.all(
      kols.map(async (kol) => {
        // Get content
        const [contents] = await pool.execute(
          `SELECT * FROM kol_post_content WHERE kol_id = ? ORDER BY updatedAt DESC LIMIT ${pageSize} OFFSET ${offset}`,
          [kolId]
        );
        return {
          ...kol,
          contents: contents,
        };
      })
    );
    res.json(kols);
  } catch (err) {
    res.status(500).json(error(err.message));
  }
});
