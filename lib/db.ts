import postgres from "postgres";

let client: postgres.Sql | undefined;

export function db(): postgres.Sql {
  if (!client) {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL is not set");
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    // prepare:false is required by the Supabase transaction pooler.
    client = postgres(url, { prepare: false, max: local ? 1 : 3, ssl: local ? false : "require" });
  }
  return client;
}
