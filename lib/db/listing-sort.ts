import { asc, desc, sql, type SQL } from "drizzle-orm";
import { listings } from "./schema";

export type ListingSort = "newest" | "oldest" | "closing" | "closing_latest" | "largest";

// SQLite sorts NULL first by default; listings with no deadline should sort
// after dated ones regardless of direction, so nullness is ordered
// explicitly ahead of the actual deadline comparison. Extracted from
// app/opportunities/page.tsx so the ordering behavior has a direct test
// against a real SQLite query instead of only being exercised via the page.
export function orderByForListingSort(sort: string): SQL[] {
  const deadlineNullsLast = sql`CASE WHEN ${listings.deadlineAt} IS NULL THEN 1 ELSE 0 END`;
  switch (sort as ListingSort) {
    case "closing":
      return [deadlineNullsLast, asc(listings.deadlineAt)];
    case "closing_latest":
      return [deadlineNullsLast, desc(listings.deadlineAt)];
    case "largest":
      return [desc(listings.dealSizeUsd)];
    case "oldest":
      return [asc(listings.createdAt)];
    default:
      return [desc(listings.createdAt)];
  }
}
