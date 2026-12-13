import { defineConfig } from "drizzle-kit";

// drizzle-kit does not read .env on its own; Next.js does for the app itself.
try {
  process.loadEnvFile(".env");
} catch {
  // No .env file: rely on DATABASE_URL from the environment.
}

const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
if (!url) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env and edit it.");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  // Migrations need a session connection; the transaction pooler in DATABASE_URL is for the app.
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
