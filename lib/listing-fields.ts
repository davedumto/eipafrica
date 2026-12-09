export type FieldSchemaEntry = {
  key: string;
  type: "text" | "textarea" | "number" | "currency" | "date" | "select" | "multiselect" | "repeater";
  label: string;
  options?: string[];
  fields?: string[];
};

export type ExtraFieldValues = Record<string, unknown>;

export type TimeFieldRule = "required" | "optional" | "hidden";

export type TimeFieldRules = {
  startDate?: TimeFieldRule;
  deadlineAt?: TimeFieldRule;
  durationDays?: TimeFieldRule;
};

export type TimeFieldValues = {
  startDate: string | null;
  deadlineAt: string | null;
  durationDays: number | null;
};

const TIME_FIELD_LABELS: Record<keyof TimeFieldRules, string> = {
  startDate: "Start date",
  deadlineAt: "End date / deadline",
  durationDays: "Duration",
};

// Server- and client-shared check for listingTypes.timeFieldRules, so a
// field marked "required" for a listing type can't be skipped just because
// a caller bypasses the wizard's UI (e.g. hits the PATCH API directly).
export function validateTimeFields(rules: TimeFieldRules, fields: TimeFieldValues): string | null {
  for (const key of Object.keys(TIME_FIELD_LABELS) as (keyof TimeFieldRules)[]) {
    const rule = rules[key] ?? "optional";
    if (rule === "required" && (fields[key] === null || fields[key] === undefined || fields[key] === "")) {
      return `${TIME_FIELD_LABELS[key]} is required for this listing type.`;
    }
  }

  if (fields.startDate && fields.deadlineAt) {
    if (new Date(fields.startDate).getTime() > new Date(fields.deadlineAt).getTime()) {
      return "Start date must be before the end date / deadline.";
    }
  }

  return null;
}

export type UrgencyLevel = "overdue" | "urgent" | "soon" | "normal";

export type Urgency = { label: string; level: UrgencyLevel };

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// Shared by the opportunities card grid and the listing detail page so the
// "Closes in N days" copy and color-coding stay in sync in one place.
export function formatUrgency(deadlineAt: Date | string | null, now: Date = new Date()): Urgency | null {
  if (!deadlineAt) return null;

  const deadline = typeof deadlineAt === "string" ? new Date(deadlineAt) : deadlineAt;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const startOfDeadlineDay = new Date(deadline.getFullYear(), deadline.getMonth(), deadline.getDate());
  const daysUntil = Math.round((startOfDeadlineDay.getTime() - startOfToday.getTime()) / MS_PER_DAY);

  if (daysUntil < 0) return { label: "Closed", level: "overdue" };
  if (daysUntil === 0) return { label: "Closes today", level: "urgent" };
  if (daysUntil === 1) return { label: "Closes tomorrow", level: "urgent" };
  if (daysUntil <= 3) return { label: `Closes in ${daysUntil} days`, level: "urgent" };
  if (daysUntil <= 14) return { label: `Closes in ${daysUntil} days`, level: "soon" };
  return { label: `Closes in ${daysUntil} days`, level: "normal" };
}

type QueryParamValue = string | string[] | undefined;

// Single-value params carry at most one value; multi-value params can
// repeat (?type=a&type=b). Declaring the shape once here means adding a new
// opportunities filter is a one-line change instead of editing two
// hand-written query-string builders in app/opportunities/page.tsx.
const MULTI_VALUE_PARAMS = ["type", "sector", "country", "stage"] as const;
const SINGLE_VALUE_PARAMS = ["q", "min", "max", "sort", "closing", "from", "to"] as const;

export type ListingQueryParams = Partial<
  Record<(typeof MULTI_VALUE_PARAMS)[number], string[]> & Record<(typeof SINGLE_VALUE_PARAMS)[number], string>
>;

function toggleValue(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

// Builds the query string for an opportunities-page link. `toggle`, when
// given, flips a single value within one multi-value param (used for the
// filter checkboxes); `overrides` sets/clears single-value params (used for
// search, sort, and resetting a filter via its chip's "×").
export function buildListingQueryString(
  current: ListingQueryParams,
  options: { toggle?: { key: (typeof MULTI_VALUE_PARAMS)[number]; value: string }; overrides?: Partial<Record<(typeof SINGLE_VALUE_PARAMS)[number], string | undefined>> } = {},
): string {
  const params = new URLSearchParams();

  for (const key of SINGLE_VALUE_PARAMS) {
    const hasOverride = options.overrides && key in options.overrides;
    const value = hasOverride ? options.overrides![key] : current[key];
    if (key === "sort" && value === "newest") continue;
    if (value) params.set(key, value);
  }

  for (const key of MULTI_VALUE_PARAMS) {
    const values =
      options.toggle?.key === key ? toggleValue(current[key] ?? [], options.toggle.value) : current[key] ?? [];
    values.forEach((v) => params.append(key, v));
  }

  return `?${params.toString()}`;
}

const BADGE_BY_SLUG: Record<string, string> = {
  "project-seeking-investment": "badge-investment",
  "project-seeking-epc": "badge-epc",
  "tender-procurement-request": "badge-tender",
  "asset-for-sale": "badge-asset",
  "investor-mandate": "badge-mandate",
  "company-service-offering": "badge-company",
};

export function badgeClassForSlug(slug: string): string {
  return BADGE_BY_SLUG[slug] ?? "badge-company";
}

export function formatFieldValue(entry: FieldSchemaEntry, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (entry.type === "multiselect" && Array.isArray(value)) {
    return value.length ? value.join(", ") : "—";
  }
  if (entry.type === "currency") {
    const n = Number(value);
    return Number.isFinite(n) ? `$${n.toLocaleString()}` : String(value);
  }
  if (entry.type === "repeater") {
    // The wizard captures repeater fields as free text, one entry per line
    // (see ListingWizard.tsx's GenericField) — not structured array-of-objects.
    // Still handle an array shape defensively in case a future editor ever
    // writes one directly (e.g. via the API without going through the wizard).
    if (Array.isArray(value)) {
      if (!value.length) return "—";
      return value
        .map((row) => {
          if (row && typeof row === "object") {
            return Object.values(row as Record<string, unknown>).filter(Boolean).join(" · ");
          }
          return String(row);
        })
        .join("\n");
    }
    if (typeof value === "string") {
      return value.trim() || "—";
    }
  }
  return String(value);
}
