import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { eq } from "drizzle-orm";
import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "./schema";
import { listings } from "./schema";
import { orderByForListingSort } from "./listing-sort";

// Builds the real CREATE TABLE statements from lib/db/schema.ts itself
// (via `drizzle-kit export`) rather than hand-maintaining a parallel DDL
// fixture here, which would silently drift out of sync with schema changes.
function buildSchemaDdl(): string {
  return execFileSync(
    "pnpm",
    ["exec", "drizzle-kit", "export", "--sql"],
    {
      cwd: new URL("../..", import.meta.url).pathname,
      encoding: "utf-8",
      env: { ...process.env, TURSO_DATABASE_URL: "libsql://placeholder", TURSO_AUTH_TOKEN: "placeholder" },
    },
  );
}

// Runs the actual CASE-based ordering against a real in-memory SQLite
// database (not a mock) — the behavior being tested is SQLite's own NULL
// sort order, which only a real query can exercise.
describe("orderByForListingSort", () => {
  const client = createClient({ url: ":memory:" });
  const db = drizzle(client, { schema });

  const orgId = "org-1";
  const userId = "user-1";
  const typeId = "type-1";

  beforeAll(async () => {
    await client.executeMultiple(buildSchemaDdl());

    await db.insert(schema.organizations).values({ id: orgId, name: "Test org", createdAt: new Date() });
    await db.insert(schema.users).values({ id: userId, name: "Test user", email: "test@example.com", createdAt: new Date() });
    await db.insert(schema.listingTypes).values({ id: typeId, slug: "test-type", name: "Test type", createdAt: new Date() });

    const base = {
      organizationId: orgId,
      createdByUserId: userId,
      listingTypeId: typeId,
      summary: "s",
      status: "live" as const,
      createdAt: new Date("2026-01-01"),
      updatedAt: new Date("2026-01-01"),
    };

    await db.insert(listings).values([
      { id: "no-deadline", title: "No deadline", ...base },
      { id: "soonest", title: "Soonest", ...base, deadlineAt: new Date("2026-02-01") },
      { id: "latest", title: "Latest", ...base, deadlineAt: new Date("2026-03-01") },
    ]);
  });

  afterAll(() => client.close());

  it("sorts no-deadline listings last when sorting by soonest deadline", async () => {
    const rows = await db
      .select({ id: listings.id })
      .from(listings)
      .where(eq(listings.status, "live"))
      .orderBy(...orderByForListingSort("closing"));

    expect(rows.map((r) => r.id)).toEqual(["soonest", "latest", "no-deadline"]);
  });

  it("sorts no-deadline listings last when sorting by latest deadline", async () => {
    const rows = await db
      .select({ id: listings.id })
      .from(listings)
      .where(eq(listings.status, "live"))
      .orderBy(...orderByForListingSort("closing_latest"));

    expect(rows.map((r) => r.id)).toEqual(["latest", "soonest", "no-deadline"]);
  });
});
