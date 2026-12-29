import mysql from "mysql2/promise";

// MySQL Database setup
console.log(`Connect DB instance: ${process.env.APP_DB_INSTANCE}`);
export const pool = mysql.createPool({
  host: process.env.APP_DB_HOST, // Replace with your MySQL host
  port: process.env.APP_DB_PORT || 3306, // Replace with your MySQL port
  user: process.env.APP_DB_USER, // Replace with your MySQL username
  password: process.env.APP_DB_PASSWORD, // Replace with your MySQL password
  database: process.env.APP_DB_NAME, // Replace with your MySQL database name
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
});

// Ensure the users table exists
export async function initializeDatabase() {
  try {
    // await pool.execute(`
    //         CREATE TABLE IF NOT EXISTS users (
    //             id INT AUTO_INCREMENT PRIMARY KEY,
    //             email VARCHAR(255) NOT NULL UNIQUE,
    //             role ENUM('admin', 'moderator', 'user') NOT NULL DEFAULT 'user',
    //             password VARCHAR(255) NOT NULL,
    //             available_coins INT DEFAULT 0,
    //             free_coins INT DEFAULT 0,
    //             total_images INT DEFAULT 0,
    //             registeredDate TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    //             lastFreeCoinsAdded TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    //         )
    //     `);
    // await pool.execute(`
    //       CREATE TABLE IF NOT EXISTS orders (
    //           id CHAR(36) PRIMARY KEY,
    //           userId INT NOT NULL,
    //           status ENUM('open', 'stage1', 'stage2', 'decline', 'offer', 'complete') NOT NULL,
    //           type ENUM('txt2img', 'img2img', 'edit', 'edit_free', 'edit_preview', 'faceswap_text_basic','faceswap_text_premium', 'faceswap_img') NOT NULL,
    //           width INT,
    //           height INT,
    //           options TEXT,
    //           inputImage VARCHAR(255),
    //           maskImage VARCHAR(255),
    //           imageUrl VARCHAR(255),
    //           privacy VARCHAR(255) DEFAULT 'private',
    //           createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    //           updatedAt DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    //           FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    //       )
    //   `);
    // await pool.execute(`
    //     CREATE TABLE IF NOT EXISTS purchase (
    //         id INT AUTO_INCREMENT PRIMARY KEY,
    //         userId INT NOT NULL,
    //         createdAt DATETIME DEFAULT CURRENT_TIMESTAMP,
    //         amount INT NOT NULL,
    //         status VARCHAR(255),
    //         metadata TEXT,
    //         FOREIGN KEY (userId) REFERENCES users(id)
    //     )
    // `);
    // refactor: convert to AI model
    // await pool.execute(`
    //     CREATE TABLE IF NOT EXISTS model (
    //       id INT AUTO_INCREMENT PRIMARY KEY,
    //       label VARCHAR(255),
    //       name TEXT,
    //       tokenType ENUM('free', 'premium'),
    //       maxSize INT,
    //       samplerName VARCHAR(255),
    //       samplerIndex VARCHAR(255),
    //       initialPrompt TEXT,
    //       initialNegPrompt TEXT,
    //       createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    //       updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    //     )
    // `);
    // await pool.execute(`
    //     CREATE TABLE IF NOT EXISTS options (
    //       id INT AUTO_INCREMENT PRIMARY KEY,
    //       name VARCHAR(255),
    //       prefix TEXT,
    //       suffix TEXT,
    //       prompt TEXT,
    //       tokenType ENUM('free', 'premium'),
    //       createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    //       updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    //     )
    // `);
    // await pool.execute(`
    //   CREATE TABLE IF NOT EXISTS model_option (
    //       modelId INT,
    //       optionId INT,
    //       PRIMARY KEY (modelId, optionId),
    //       FOREIGN KEY (modelId) REFERENCES model(id) ON DELETE CASCADE,
    //       FOREIGN KEY (optionId) REFERENCES options(id) ON DELETE CASCADE
    //   );
    // `);

    // await pool.execute(
    //   `CREATE TABLE IF NOT EXISTS kol_model (
    //     id INT AUTO_INCREMENT PRIMARY KEY,
    //     name VARCHAR(255) NOT NULL,
    //     other_name TEXT,
    //     avatar VARCHAR(255),
    //     num_posts INT DEFAULT 0,
    //     num_likes INT DEFAULT 0,
    //     num_views INT DEFAULT 0,
    //     instagram VARCHAR(255),
    //     latest_post_url VARCHAR(255),
    //     last_crawl_page INT DEFAULT 0,
    //     onlyfans VARCHAR(255),
    //     fansly VARCHAR(255),
    //     candfans VARCHAR(255),
    //     twitter VARCHAR(255),
    //     camsoda VARCHAR(255),
    //     createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    //     updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    //     createdBy INT,
    //     FOREIGN KEY (createdBy) REFERENCES users(id) ON DELETE CASCADE
    //   )`
    // );

    // await pool.execute(
    //   `
    //     CREATE TABLE IF NOT EXISTS kol_post (
    //       id INT AUTO_INCREMENT PRIMARY KEY,
    //       source_url VARCHAR(255) NOT NULL,
    //       num_likes INT DEFAULT 0,
    //       num_views INT DEFAULT 0,
    //       num_content INT DEFAULT 0,
    //       done TINYINT DEFAULT 0,
    //       createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    //       updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    //       createdBy INT,
    //       kol_id INT NOT NULL,
    //       FOREIGN KEY (kol_id) REFERENCES kol_model(id) ON DELETE CASCADE
    //     )
    //   `
    // );

    // await pool.execute(
    //   `
    //     CREATE TABLE IF NOT EXISTS kol_post_content (
    //       id BIGINT AUTO_INCREMENT PRIMARY KEY,
    //       source_url VARCHAR(2000) NOT NULL,
    //       online_url VARCHAR(2000) NOT NULL,
    //       num_likes INT DEFAULT 0,
    //       num_views INT DEFAULT 0,
    //       hash BINARY(32) NOT NULL,
    //       phash BIGINT NOT NULL,
    //       createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    //       updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    //       kol_post_id INT NOT NULL,
    //       kol_id INT NOT NULL,
    //       FOREIGN KEY (kol_post_id) REFERENCES kol_post(id) ON DELETE CASCADE,
    //       FOREIGN KEY (kol_id) REFERENCES kol_model(id) ON DELETE CASCADE
    //     )
    //   `
    // );
    // await pool.execute(
    //   `CREATE TABLE IF NOT EXISTS photo (
    //     id CHAR(36) PRIMARY KEY,
    //     link TEXT NOT NULL,
    //     num_likes INT DEFAULT 0,
    //     num_views INT DEFAULT 0,
    //     type ENUM('original', 'edit', 'face_swap') DEFAULT 'original' NOT NULL,
    //     createdAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    //     updatedAt TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    //     createdBy INT,
    //     kol_model_id CHAR(36),
    //     originalId CHAR(36),

    //     FOREIGN KEY (createdBy) REFERENCES users(id) ON DELETE CASCADE,
    //     FOREIGN KEY (kol_model_id) REFERENCES kol_model(id) ON DELETE CASCADE,
    //     FOREIGN KEY (originalId) REFERENCES photo(id)
    //   )`
    // );

    console.log("Database initialized");
  } catch (error) {
    console.error("Error initializing database:", error);
  }
}
