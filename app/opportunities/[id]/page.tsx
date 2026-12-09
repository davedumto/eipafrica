import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import {
  countries,
  enquiries,
  listingDocuments,
  listingImages,
  listingTypes,
  listings,
  organizations,
  savedListings,
  sectors,
} from "@/lib/db/schema";
import { asc } from "drizzle-orm";
import Link from "next/link";
import AppBar from "@/app/components/AppBar";
import EnquiryActions from "./EnquiryActions";
import ListingGallery from "./ListingGallery";
import {
  badgeClassForSlug,
  formatFieldValue,
  formatUrgency,
  type FieldSchemaEntry,
} from "@/lib/listing-fields";

export default async function ListingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const session = await auth();
  const userId = session?.user?.id;
  const isLoggedIn = Boolean(userId);

  const [listing] = await db.select().from(listings).where(eq(listings.id, id)).limit(1);

  if (!listing) notFound();
  // Closed listings stay visible (read-only) so people can see what they
  // missed; anything else non-live (draft/pending_review/paused) is still
  // hidden from public view — owners/admins previewing those is a later pass.
  if (listing.status !== "live" && listing.status !== "closed") {
    notFound();
  }
  if (listing.visibility === "private") notFound();
  if (listing.visibility === "members_only" && !isLoggedIn) notFound();
  // Browsing listing cards needs no account; full listing details do (see Hero's
  // copy on the homepage) — so a public listing's detail page still requires login,
  // same as every other gated page in the app, redirecting back here afterward.
  if (!isLoggedIn) redirect(`/login?next=/opportunities/${id}`);

  const [[type], [org], allCountries, [sector], docs, images, [saved]] = await Promise.all([
    db.select().from(listingTypes).where(eq(listingTypes.id, listing.listingTypeId)).limit(1),
    db.select().from(organizations).where(eq(organizations.id, listing.organizationId)).limit(1),
    db.select().from(countries),
    listing.sectorId
      ? db.select().from(sectors).where(eq(sectors.id, listing.sectorId)).limit(1)
      : Promise.resolve([null]),
    db.select().from(listingDocuments).where(eq(listingDocuments.listingId, listing.id)),
    db
      .select()
      .from(listingImages)
      .where(eq(listingImages.listingId, listing.id))
      .orderBy(asc(listingImages.sortOrder), asc(listingImages.createdAt)),
    userId
      ? db
          .select({ id: savedListings.id })
          .from(savedListings)
          .where(and(eq(savedListings.userId, userId), eq(savedListings.listingId, listing.id)))
          .limit(1)
      : Promise.resolve([null]),
  ]);

  // An accepted enquiry from this viewer reveals the owner org name even if the listing is anonymous.
  let revealOwner = !listing.isAnonymous;
  if (listing.isAnonymous && userId) {
    const [accepted] = await db
      .select({ id: enquiries.id })
      .from(enquiries)
      .where(
        and(
          eq(enquiries.listingId, listing.id),
          eq(enquiries.fromUserId, userId),
          eq(enquiries.status, "accepted"),
        ),
      )
      .limit(1);
    revealOwner = Boolean(accepted);
  }

  // An accepted document-request enquiry from this viewer unlocks confidential document downloads.
  let hasDocumentAccess = false;
  if (userId) {
    const [acceptedRequest] = await db
      .select({ id: enquiries.id })
      .from(enquiries)
      .where(
        and(
          eq(enquiries.listingId, listing.id),
          eq(enquiries.fromUserId, userId),
          eq(enquiries.type, "document_request"),
          eq(enquiries.status, "accepted"),
        ),
      )
      .limit(1);
    hasDocumentAccess = Boolean(acceptedRequest);
  }

  const countryById = new Map(allCountries.map((c) => [c.id, c]));
  const countryNames = Array.isArray(listing.countryIds)
    ? (listing.countryIds as string[])
        .map((cid) => countryById.get(cid)?.name)
        .filter(Boolean)
        .join(", ")
    : "";

  const fieldSchema = (type?.fieldSchema ?? []) as FieldSchemaEntry[];
  const extraFields = (listing.extraFields ?? {}) as Record<string, unknown>;

  const dealLabel =
    listing.dealSizeAmount && listing.dealSizeCurrency
      ? `${listing.dealSizeCurrency} ${Number(listing.dealSizeAmount).toLocaleString()}`
      : listing.dealSizeUsd
        ? `$${Number(listing.dealSizeUsd).toLocaleString()}`
        : null;

  const publicDocs = docs.filter((d) => d.tag === "public");
  const confidentialDocs = docs.filter((d) => d.tag === "confidential");
  const urgency = formatUrgency(listing.deadlineAt);

  return (
    <div className="appshell">
      <AppBar />
      <main className="sec light">
        <div className="in">
          <div className="detail-head">
            {type && <span className={`badge ${badgeClassForSlug(type.slug)}`}>{type.name}</span>}
            {listing.status === "closed" && <span className="badge badge-status-closed">Closed</span>}
            {listing.projectStage && <span className="eyebrow">{listing.projectStage.replace("_", " ").toUpperCase()}</span>}
            <h1>{listing.title}</h1>
            <div className="detail-meta">
              <span>{countryNames || listing.region || "—"}</span>
              {sector && <span>{sector.name}</span>}
              {listing.deadlineAt && <span>Closes {new Date(listing.deadlineAt).toLocaleDateString()}</span>}
              {urgency && (
                <span className={`closing closing--${urgency.level}`}>{urgency.label}</span>
              )}
            </div>
          </div>

          <dl className="stat-strip">
            {dealLabel && (
              <div className="stat-primary">
                <span className="stat-icon">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                    <circle cx="8" cy="8" r="6.25" />
                    <path d="M8 4.5v7M10 6.2c0-.9-.9-1.7-2-1.7s-2 .7-2 1.6.9 1.3 2 1.5c1.1.2 2 .6 2 1.5S9.1 11 8 11s-2-.7-2-1.5" strokeLinecap="round" />
                  </svg>
                </span>
                <div>
                  <dt>Deal size</dt>
                  <dd>{dealLabel}</dd>
                </div>
              </div>
            )}
            {listing.projectStage && (
              <div>
                <span className="stat-icon">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                    <path d="M2 14 6 6l3 3 5-7" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <div>
                  <dt>Stage</dt>
                  <dd style={{ textTransform: "capitalize" }}>{listing.projectStage.replace("_", " ")}</dd>
                </div>
              </div>
            )}
            {sector && (
              <div>
                <span className="stat-icon">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                    <path d="M8 1.5 14.5 5v6L8 14.5 1.5 11V5Z" strokeLinejoin="round" />
                  </svg>
                </span>
                <div>
                  <dt>Sector</dt>
                  <dd>{sector.name}</dd>
                </div>
              </div>
            )}
            <div>
              <span className="stat-icon">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                  <path d="M8 14.5S13 10 13 6.5a5 5 0 0 0-10 0C3 10 8 14.5 8 14.5Z" strokeLinejoin="round" />
                  <circle cx="8" cy="6.5" r="1.75" />
                </svg>
              </span>
              <div>
                <dt>Location</dt>
                <dd>{countryNames || listing.region || "—"}</dd>
              </div>
            </div>
            {listing.startDate && (
              <div>
                <span className="stat-icon">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                    <rect x="2" y="3" width="12" height="11" rx="2" />
                    <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" strokeLinecap="round" />
                  </svg>
                </span>
                <div>
                  <dt>Starts</dt>
                  <dd>{new Date(listing.startDate).toLocaleDateString()}</dd>
                </div>
              </div>
            )}
            {listing.deadlineAt && (
              <div>
                <span className="stat-icon">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                    <rect x="2" y="3" width="12" height="11" rx="2" />
                    <path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" strokeLinecap="round" />
                  </svg>
                </span>
                <div>
                  <dt>Closes</dt>
                  <dd>{new Date(listing.deadlineAt).toLocaleDateString()}</dd>
                </div>
              </div>
            )}
            {listing.durationDays != null && (
              <div>
                <span className="stat-icon">
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                    <circle cx="8" cy="8" r="6.25" />
                    <path d="M8 4.5V8l2.5 1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <div>
                  <dt>Duration</dt>
                  <dd>{listing.durationDays} day{listing.durationDays === 1 ? "" : "s"}</dd>
                </div>
              </div>
            )}
          </dl>

          {images.length > 0 && <ListingGallery images={images.map((img) => ({ id: img.id, url: img.url }))} />}

          <div className="detail-grid">
            <div>
              <section className="detail-section">
                <h2>Summary</h2>
                {listing.city && (
                  <p style={{ marginTop: 10, fontSize: 13, color: "var(--on-bone-faint)" }}>{listing.city}</p>
                )}
                <p style={{ marginTop: 12, fontSize: 16, lineHeight: 1.6, color: "var(--on-bone-muted)" }}>
                  {listing.summary}
                </p>
                {listing.description && (
                  <p style={{ marginTop: 16, fontSize: 15, lineHeight: 1.6, color: "var(--on-bone-muted)" }}>
                    {listing.description}
                  </p>
                )}
              </section>

              {fieldSchema.length > 0 && (
                <section className="detail-section">
                  <h2>{type?.name} details</h2>
                  <dl className="fieldlist">
                    {fieldSchema.map((entry) => (
                      <div key={entry.key}>
                        <dt>{entry.label}</dt>
                        <dd style={entry.type === "repeater" ? { whiteSpace: "pre-line" } : undefined}>
                          {formatFieldValue(entry, extraFields[entry.key])}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}

              {docs.length > 0 && (
                <section className="detail-section">
                  <h2>Documents</h2>
                  <div className="doclist">
                    {publicDocs.map((d) => (
                      <div className="docrow" key={d.id}>
                        <span className="name">
                          {d.filename}
                          <span className="doctag">Public</span>
                        </span>
                        <a className="btn-outline" href={`/api/listings/${listing.id}/documents/${d.id}/download`}>
                          Download
                        </a>
                      </div>
                    ))}
                    {confidentialDocs.map((d) => (
                      <div className="docrow" key={d.id}>
                        <span className="name">
                          {d.filename}
                          <span className="doctag confidential">Confidential</span>
                        </span>
                        {hasDocumentAccess ? (
                          <a className="btn-outline" href={`/api/listings/${listing.id}/documents/${d.id}/download`}>
                            Download
                          </a>
                        ) : (
                          <span style={{ color: "var(--on-bone-faint)", fontSize: 13 }}>
                            Request access to view
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>

            <aside className="detail-side">
              <div className="detail-side-org">
                <span className="lab">Posted by</span>
                {revealOwner && org ? (
                  <Link className="org" href={`/organizations/${org.id}`}>
                    {org.name}
                  </Link>
                ) : (
                  <span className="org">Anonymous developer</span>
                )}
                {org?.isVerified && (
                  <span className="verified" style={{ display: "flex", width: "fit-content" }}>
                    ✓ Verified organization
                  </span>
                )}
              </div>
              <div className="detail-side-actions">
                <EnquiryActions
                  listingId={listing.id}
                  isLoggedIn={isLoggedIn}
                  isTender={type?.slug === "tender-procurement-request"}
                  initiallySaved={Boolean(saved)}
                  isOpen={listing.status === "live"}
                />
              </div>
            </aside>
          </div>
        </div>
      </main>
    </div>
  );
}
