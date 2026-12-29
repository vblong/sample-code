import { Sequelize } from "sequelize";
import { SequelizeStorage, Umzug } from "umzug";
import { pathToFileURL } from "url";

export const sequelize = new Sequelize(
  process.env.APP_DB_NAME,
  process.env.APP_DB_USER,
  process.env.APP_DB_PASSWORD,
  {
    host: "localhost",
    port: process.env.APP_DB_PORT || 3306,
    dialect: "mysql",
    logging: true,
  },
);

export async function syncDB() {
  await sequelize.sync();
  console.log("Synced DB.");
}

const umzug = new Umzug({
  migrations: {
    glob: "./dist/migrations/*.js",
    resolve: ({ name, path, context }) => ({
      name,
      up: async () => {
        const migration = await import(pathToFileURL(path).href);
        return migration.up(context, Sequelize);
      },
      down: async () => {
        const migration = await import(pathToFileURL(path).href);
        return migration.down(context, Sequelize);
      },
    }),
  },
  context: sequelize.getQueryInterface(),
  storage: new SequelizeStorage({ sequelize }),
  logger: console,
});

export async function runMigrations() {
  try {
    await sequelize.authenticate();
    console.log("Database connected.");

    const migrations = await umzug.up();
    console.log(
      "Migrations run:",
      migrations.map((m) => m.name),
    );
    return Promise.resolve(true);
  } catch (err) {
    console.error("Migration error:", err);
    return Promise.reject(new Error("Migration failed"));
  }
}
