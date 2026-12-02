/**
 * t-asset's database: one studio's clients, projects, assets and their review links. Files live in
 * Vercel Blob (or the local dev store); `studio_files` holds their keys. Tamtree fills in the
 * derived renditions and the metadata (plan §5.3).
 */
import { sql } from "drizzle-orm";

import type { InvoiceBillTo, InvoiceDiscount, InvoiceLine, InvoiceStudio } from "@/lib/studio/invoice";
import {
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  type AnyPgColumn,
  primaryKey,
  real,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

// ── tenancy ────────────────────────────────────────────────────────────────
export const orgs = pgTable("orgs", {
  id: id(),
  name: text("name").notNull(),
  createdAt: createdAt(),
});

export const memberRole = pgEnum("member_role", ["owner", "editor"]);

export const members = pgTable(
  "members",
  {
    id: id(),
    orgId: uuid("org_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    name: text("name"),
    role: memberRole("role").notNull().default("owner"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("members_org_email").on(t.orgId, t.email)],
);

export const sessions = pgTable("sessions", {
  id: id(),
  memberId: uuid("member_id").notNull().references(() => members.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

// ── Studio Review ───────────────────────────────────────────────────────────
// Client → Project → Asset → Variation → Version, shared by link + passcode.

export const studioRoomTheme = pgEnum("studio_room_theme", ["light", "dark", "auto"]);
export const studioProjectStatus = pgEnum("studio_project_status", ["active", "paused", "delivered"]);
export const studioAssetKind = pgEnum("studio_asset_kind", ["image", "video", "document"]);
export const studioVersionStatus = pgEnum("studio_version_status", ["in_review", "changes_requested", "approved"]);
/** Notes on a version from whatever made it. A short cut by the shorts pipeline sets all of these. */
export type VersionMeta = { source?: "upload" | "shorts" | "api"; /** Review API: release to the client once the upload completes. */ releaseOnComplete?: boolean; why?: string; hook?: string; closing?: string; durationS?: number; shortId?: string };
/** `uploading`: the browser is still sending the original. `pending`: Tamtree is making the renditions. */
export const studioProcessing = pgEnum("studio_processing", ["uploading", "pending", "ready", "failed"]);
export const studioDownloadPolicy = pgEnum("studio_download_policy", ["none", "after_approval", "always", "after_payment"]);
export const studioVersionMode = pgEnum("studio_version_mode", ["latest", "pinned"]);
export const studioDecisionKind = pgEnum("studio_decision", ["approved", "changes_requested"]);

/** One uploaded file and its derived renditions. Keys are BlobStore keys; renditions are null until Tamtree has made them. */
export const studioFiles = pgTable(
  "studio_files",
  {
    id: id(),
    orgId: uuid("org_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
    /** Null once a video's original has been deleted to save space (plan §5.3); downloads then get the clean preview. */
    originalKey: text("original_key"),
    originalName: text("original_name").notNull(),
    mime: text("mime").notNull(),
    /** Size of the original as uploaded. */
    bytes: bigint("bytes", { mode: "number" }).notNull(),
    /** Everything Tamtree stored for this file, for the storage meter. */
    derivedBytes: bigint("derived_bytes", { mode: "number" }).notNull().default(0),
    /** Hex SHA-256 of the original, computed by Tamtree from the stored file. A sign-off records it. */
    sha256: text("sha256"),
    width: integer("width"),
    height: integer("height"),
    durationS: real("duration_s"),
    /** Frame rate as ffprobe reports it (30000/1001 stays exact). */
    fpsNum: integer("fps_num"),
    fpsDen: integer("fps_den"),
    /** Documents only: pages in the PDF (and in its proofs). */
    pageCount: integer("page_count"),
    previewKey: text("preview_key"),
    thumbKey: text("thumb_key"),
    posterKey: text("poster_key"),
    wmPreviewKey: text("wm_preview_key"),
    processing: studioProcessing("processing").notNull().default("uploading"),
    /** When a Tamtree run took this file, so two runs don't make the same renditions. */
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    attempts: integer("attempts").notNull().default(0),
    /** Plain English, shown to the owner when processing fails. */
    error: text("error"),
    createdAt: createdAt(),
  },
  (t) => [index("studio_files_org").on(t.orgId), index("studio_files_processing").on(t.processing, t.createdAt)],
);

/** Blobs whose delete failed; the daily cleanup tries again. */
export const deletedBlobs = pgTable("deleted_blobs", {
  key: text("key").primaryKey(),
  failedAt: timestamp("failed_at", { withTimezone: true }).notNull().defaultNow(),
  attempts: integer("attempts").notNull().default(1),
});

export const studioBrand = pgTable("studio_brand", {
  orgId: uuid("org_id").primaryKey().references(() => orgs.id, { onDelete: "cascade" }),
  studioName: text("studio_name").notNull(),
  accentHex: text("accent_hex").notNull().default("#1f6feb"),
  roomTheme: studioRoomTheme("room_theme").notNull().default("light"),
  website: text("website"),
  supportEmail: text("support_email"),
  // Invoicing (planning/2026-10-08-invoices). The name on an invoice is `legal_name`, else `studio_name`.
  legalName: text("legal_name"),
  abn: text("abn"),
  address: text("address"),
  gstRegistered: boolean("gst_registered").notNull().default(false),
  paymentTermsDays: integer("payment_terms_days").notNull().default(30),
  /** Null means the standard terms (DEFAULT_TERMS). */
  invoiceTerms: text("invoice_terms"),
  bankAccountName: text("bank_account_name"),
  bankBsb: text("bank_bsb"),
  bankAccountNo: text("bank_account_no"),
  payByPost: boolean("pay_by_post").notNull().default(true),
  invoicePrefix: text("invoice_prefix").notNull().default("PD"),
  /** The number the next issued invoice takes; issuing increments it in the same transaction. */
  nextInvoiceNo: integer("next_invoice_no").notNull().default(1),
  /** A small data: URL (PNG, JPEG, WebP or SVG), so a logo needs no Blob file or Tamtree step. */
  invoiceLogo: text("invoice_logo"),
  updatedAt: updatedAt(),
});

export const studioClients = pgTable(
  "studio_clients",
  {
    id: id(),
    orgId: uuid("org_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    company: text("company"),
    contacts: jsonb("contacts").$type<{ name: string; email: string; role?: string }[]>().notNull().default([]),
    notes: text("notes").notNull().default(""),
    billingAddress: text("billing_address"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("studio_clients_org").on(t.orgId)],
);

export const studioProjects = pgTable(
  "studio_projects",
  {
    id: id(),
    orgId: uuid("org_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
    clientId: uuid("client_id").notNull().references(() => studioClients.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    dueDate: text("due_date"),
    roundsIncluded: integer("rounds_included").notNull().default(2),
    status: studioProjectStatus("status").notNull().default("active"),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("studio_projects_org").on(t.orgId), index("studio_projects_client").on(t.clientId)],
);

export const studioAssets = pgTable(
  "studio_assets",
  {
    id: id(),
    projectId: uuid("project_id").notNull().references(() => studioProjects.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    kind: studioAssetKind("kind").notNull(),
    sort: integer("sort").notNull().default(0),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    /**
     * The producer's own name for it (Review API, planning/2026-11-08-review-loop §2.2), e.g.
     * `tamshoot:project/8f2c…/script`. Unique per project here; the service also refuses one that
     * another project of the same studio already holds.
     */
    externalRef: text("external_ref"),
    createdAt: createdAt(),
  },
  (t) => [index("studio_assets_project").on(t.projectId), uniqueIndex("studio_assets_project_external_ref").on(t.projectId, t.externalRef).where(sql`${t.externalRef} is not null`)],
);

/** A parallel design direction ("Option A"). Every asset has at least "Main". */
export const studioVariations = pgTable(
  "studio_variations",
  {
    id: id(),
    assetId: uuid("asset_id").notNull().references(() => studioAssets.id, { onDelete: "cascade" }),
    label: text("label").notNull().default("Main"),
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("studio_variations_asset").on(t.assetId)],
);

/** One iteration of a variation. Comments, decisions and compare all belong here. */
export const studioVersions = pgTable(
  "studio_versions",
  {
    id: id(),
    variationId: uuid("variation_id").notNull().references(() => studioVariations.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    fileId: uuid("file_id").notNull().references(() => studioFiles.id),
    changeNote: text("change_note").notNull().default(""),
    status: studioVersionStatus("status").notNull().default("in_review"),
    createdBy: uuid("created_by").references(() => members.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    /**
     * When guests may see this version. Null = internal: only the studio sees it, comments on it
     * and gets new versions of it (agent drafts start here); the owner releases it to the client.
     * An owner's own upload is released at once (the default).
     */
    releasedAt: timestamp("released_at", { withTimezone: true }).defaultNow(),
    /** What made it and why, for the reviewer. */
    meta: jsonb("meta").$type<VersionMeta>().notNull().default({}),
    /** The producer's name for this version (Review API); creating it again returns this row. */
    externalRef: text("external_ref"),
    /** The version this one was made from (a render's script), in the same project (§5 of the review-loop design). */
    builtFromVersionId: uuid("built_from_version_id").references((): AnyPgColumn => studioVersions.id, { onDelete: "set null" }),
  },
  (t) => [
    uniqueIndex("studio_versions_variation_number").on(t.variationId, t.number),
    uniqueIndex("studio_versions_variation_external_ref").on(t.variationId, t.externalRef).where(sql`${t.externalRef} is not null`),
    index("studio_versions_built_from").on(t.builtFromVersionId),
  ],
);

/**
 * A review link. The URL token is stored twice: hashed for lookup, and AES-GCM encrypted
 * (STUDIO_SECRET) so the owner can copy the link again. The passcode is encrypted, never hashed,
 * for the same reason.
 */
export const studioShares = pgTable(
  "studio_shares",
  {
    id: id(),
    orgId: uuid("org_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull().references(() => studioProjects.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    message: text("message").notNull().default(""),
    notes: jsonb("notes").$type<string[]>().notNull().default([]),
    tokenHash: text("token_hash").notNull().unique(),
    tokenEnc: text("token_enc").notNull(),
    passcodeEnc: text("passcode_enc").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    downloadPolicy: studioDownloadPolicy("download_policy").notNull().default("after_approval"),
    /** The invoice whose payment unlocks downloads under `after_payment`; must be for this project's client. */
    invoiceId: uuid("invoice_id").references((): AnyPgColumn => studioInvoices.id, { onDelete: "set null" }),
    /** Tasset's own tiled watermark over the previews. Off: studios render their own marks into what they upload. */
    watermark: boolean("watermark").notNull().default(false),
    commentsOpen: boolean("comments_open").notNull().default(true),
    versionMode: studioVersionMode("version_mode").notNull().default("latest"),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => members.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("studio_shares_project").on(t.projectId)],
);

/**
 * The deliverables of a version (planning/2026-10-31-tasset-deliverables): the SVG, AI, EPS, PDF or
 * ZIP files a client takes away. Never shown in the room, only listed and downloaded under the
 * share's download rules.
 */
export const studioVersionFiles = pgTable(
  "studio_version_files",
  {
    id: id(),
    versionId: uuid("version_id").notNull().references(() => studioVersions.id, { onDelete: "cascade" }),
    fileId: uuid("file_id").notNull().references(() => studioFiles.id),
    label: text("label").notNull(),
    sort: integer("sort").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("studio_version_files_version_file").on(t.versionId, t.fileId), index("studio_version_files_file").on(t.fileId)],
);

export const studioShareItems = pgTable(
  "studio_share_items",
  {
    shareId: uuid("share_id").notNull().references(() => studioShares.id, { onDelete: "cascade" }),
    assetId: uuid("asset_id").notNull().references(() => studioAssets.id, { onDelete: "cascade" }),
    sort: integer("sort").notNull().default(0),
    /** Used when the share's version_mode is `pinned`. */
    pinnedVersionIds: jsonb("pinned_version_ids").$type<string[]>().notNull().default([]),
  },
  (t) => [primaryKey({ columns: [t.shareId, t.assetId] })],
);

/** A guest who opened a share and gave a name and email. Email is stored lower-case. */
export const studioReviewers = pgTable(
  "studio_reviewers",
  {
    id: id(),
    shareId: uuid("share_id").notNull().references(() => studioShares.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("studio_reviewers_share_email").on(t.shareId, t.email)],
);

export const studioShareSessions = pgTable(
  "studio_share_sessions",
  {
    id: id(),
    shareId: uuid("share_id").notNull().references(() => studioShares.id, { onDelete: "cascade" }),
    /** Null between the passcode gate and the identity step. */
    reviewerId: uuid("reviewer_id").references(() => studioReviewers.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    ip: text("ip"),
    ua: text("ua"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("studio_share_sessions_share").on(t.shareId)],
);

/**
 * Two levels: a root (numbered per version, may carry an annotation) and replies to it.
 * `quoteId` points at another reply in the same thread ("replying to Sam: …").
 */
export const studioComments = pgTable(
  "studio_comments",
  {
    id: id(),
    versionId: uuid("version_id").notNull().references(() => studioVersions.id, { onDelete: "cascade" }),
    parentId: uuid("parent_id").references((): AnyPgColumn => studioComments.id, { onDelete: "cascade" }),
    quoteId: uuid("quote_id").references((): AnyPgColumn => studioComments.id, { onDelete: "set null" }),
    /** Roots only: #n on the canvas and in the rail. */
    number: integer("number"),
    authorMemberId: uuid("author_member_id").references(() => members.id, { onDelete: "set null" }),
    authorReviewerId: uuid("author_reviewer_id").references(() => studioReviewers.id, { onDelete: "set null" }),
    /** The name shown, kept so a deleted author still reads correctly. */
    authorLabel: text("author_label").notNull(),
    body: text("body").notNull(),
    /** `{v:1, shape, x, y, w?, h?, t?, tEnd?, frame?}`, normalised 0..1 (src/lib/studio/annotation.ts). */
    annotation: jsonb("annotation").$type<Record<string, unknown> | null>(),
    /** Owner and editor only; never sent to the review room. */
    internal: boolean("internal").notNull().default(false),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
    resolvedByLabel: text("resolved_by_label"),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    index("studio_comments_version").on(t.versionId, t.createdAt),
    index("studio_comments_parent").on(t.parentId),
    uniqueIndex("studio_comments_version_number").on(t.versionId, t.number).where(sql`${t.parentId} is null`),
    check("studio_comments_reply_shape", sql`${t.parentId} is null or (${t.number} is null and ${t.annotation} is null)`),
    check("studio_comments_root_numbered", sql`${t.parentId} is not null or ${t.number} is not null`),
    check("studio_comments_quote_needs_parent", sql`${t.quoteId} is null or ${t.parentId} is not null`),
  ],
);

/** Sign-off record. Append-only: a trigger in the initial migration refuses UPDATE (bar the reviewer unlink). */
export const studioDecisions = pgTable(
  "studio_decisions",
  {
    id: id(),
    versionId: uuid("version_id").notNull().references(() => studioVersions.id, { onDelete: "cascade" }),
    reviewerId: uuid("reviewer_id").references(() => studioReviewers.id, { onDelete: "set null" }),
    decision: studioDecisionKind("decision").notNull(),
    signedName: text("signed_name").notNull(),
    email: text("email").notNull(),
    ip: text("ip"),
    ua: text("ua"),
    fileSha256: text("file_sha256").notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [index("studio_decisions_version").on(t.versionId, t.createdAt)],
);

/** Activity log. A later Tamtree flow can send notifications from it. */
export const studioEvents = pgTable(
  "studio_events",
  {
    id: id(),
    orgId: uuid("org_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").references(() => studioProjects.id, { onDelete: "cascade" }),
    shareId: uuid("share_id").references(() => studioShares.id, { onDelete: "set null" }),
    actorLabel: text("actor_label").notNull(),
    type: text("type").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
    /**
     * Where a guest did it from: the browser session (a passcode entry) and the request's address
     * and user agent. Kept out of `payload`, which hooks receive as is; only the studio's log shows them.
     */
    sessionId: uuid("session_id").references(() => studioShareSessions.id, { onDelete: "set null" }),
    ip: text("ip"),
    ua: text("ua"),
    createdAt: createdAt(),
  },
  (t) => [
    index("studio_events_project").on(t.projectId, t.createdAt),
    index("studio_events_share").on(t.shareId, t.createdAt),
    // The hooks pull feed reads an org's newest events of a few types.
    index("studio_events_org").on(t.orgId, t.createdAt),
  ],
);

// ── Hooks ──────────────────────────────────────────────────────────────────
// planning/2026-10-07-tasset-workflow-hooks §5.1, adopted by planning/2026-11-08-review-loop §3.
// `studio_events` is the outbox: a push hook gets one delivery row per event it wants.
export const hookMode = pgEnum("hook_mode", ["push", "pull"]);
export const hookDeliveryStatus = pgEnum("hook_delivery_status", ["pending", "delivered", "failed"]);

/** Any HTTPS endpoint (tamshoot, Tamtree, a customer's tool) told about studio events. At most 10 per studio. */
export const hookSubscriptions = pgTable(
  "hook_subscriptions",
  {
    id: id(),
    orgId: uuid("org_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    mode: hookMode("mode").notNull(),
    /** Catalogue types (services/hooks/catalogue.ts); never empty. */
    events: text("events").array().notNull(),
    /** Push: where to POST, https only outside dev. */
    url: text("url"),
    /** Push: the signing secret, AES-GCM with STUDIO_SECRET (lib/studio/crypto.ts). */
    secretEnc: text("secret_enc"),
    /** Pull: sha256 of the feed bearer token. */
    feedTokenHash: text("feed_token_hash").unique(),
    /** The last 4 characters of the secret or token, shown after creation. */
    credentialHint: text("credential_hint"),
    enabled: boolean("enabled").notNull().default(true),
    lastSuccessAt: timestamp("last_success_at", { withTimezone: true }),
    lastErrorAt: timestamp("last_error_at", { withTimezone: true }),
    /** Short; never contains the secret. */
    lastError: text("last_error"),
    lastPolledAt: timestamp("last_polled_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("hook_subscriptions_org").on(t.orgId),
    check("hook_subscriptions_events_nonempty", sql`cardinality(${t.events}) > 0`),
    check("hook_subscriptions_push_url", sql`${t.mode} <> 'push' or (${t.url} is not null and ${t.secretEnc} is not null)`),
    check("hook_subscriptions_pull_token", sql`${t.mode} <> 'pull' or ${t.feedTokenHash} is not null`),
  ],
);

/** One push of one event to one hook. Retried 1 h, 6 h, 24 h after a retryable failure, then `failed`. */
export const hookDeliveries = pgTable(
  "hook_deliveries",
  {
    eventId: uuid("event_id").notNull().references(() => studioEvents.id, { onDelete: "cascade" }),
    subscriptionId: uuid("subscription_id").notNull().references(() => hookSubscriptions.id, { onDelete: "cascade" }),
    status: hookDeliveryStatus("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    lastHttpStatus: integer("last_http_status"),
    lastError: text("last_error"),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.eventId, t.subscriptionId] }),
    index("hook_deliveries_due").on(t.status, t.nextAttemptAt),
    index("hook_deliveries_subscription").on(t.subscriptionId, t.createdAt),
  ],
);

/**
 * Review API bearer tokens (`tt_live_…`), for producers such as tamshoot. Only the hash is kept;
 * the token is shown once. Every API query is scoped to the token's org.
 */
export const studioApiTokens = pgTable(
  "studio_api_tokens",
  {
    id: id(),
    orgId: uuid("org_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    /** The last 4 characters, so the owner can tell tokens apart. */
    tokenHint: text("token_hint").notNull(),
    scopes: text("scopes").array().$type<ApiScope[]>().notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("studio_api_tokens_org").on(t.orgId)],
);
export type ApiScope = "review:read" | "review:write";

/** Fixed-window counters for the gate, sign-in, comment posting and identity creation. */
export const studioRateLimits = pgTable(
  "studio_rate_limits",
  {
    bucket: text("bucket").notNull(),
    key: text("key").notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.bucket, t.key, t.windowStart] })],
);

// ── Invoices ───────────────────────────────────────────────────────────────
// planning/2026-10-08-invoices. A draft reads the studio and client live; issuing assigns the
// number and freezes both into `snapshot`, so a later change (a new address) leaves it as sent.

export const studioInvoiceStatus = pgEnum("studio_invoice_status", ["draft", "issued", "paid", "void"]);

export const studioInvoices = pgTable(
  "studio_invoices",
  {
    id: id(),
    orgId: uuid("org_id").notNull().references(() => orgs.id, { onDelete: "cascade" }),
    /** No action (checked at the end of the statement, so an org delete still cascades): a client with invoices is archived, not deleted. */
    clientId: uuid("client_id").notNull().references(() => studioClients.id, { onDelete: "no action" }),
    projectId: uuid("project_id").references(() => studioProjects.id, { onDelete: "set null" }),
    /** Null while a draft. */
    number: text("number"),
    status: studioInvoiceStatus("status").notNull().default("draft"),
    issueDate: text("issue_date").notNull(),
    dueDate: text("due_date").notNull(),
    /** Always at full price; cents. */
    lines: jsonb("lines").$type<InvoiceLine[]>().notNull().default([]),
    discount: jsonb("discount").$type<InvoiceDiscount>(),
    notes: text("notes").notNull().default(""),
    /** Kept in step with the lines, for the list. */
    totalCents: integer("total_cents").notNull().default(0),
    snapshot: jsonb("snapshot").$type<{ studio: InvoiceStudio; billTo: InvoiceBillTo } | null>(),
    issuedAt: timestamp("issued_at", { withTimezone: true }),
    paidAt: timestamp("paid_at", { withTimezone: true }),
    voidedAt: timestamp("voided_at", { withTimezone: true }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("studio_invoices_org").on(t.orgId, t.createdAt),
    index("studio_invoices_client").on(t.clientId),
    uniqueIndex("studio_invoices_org_number").on(t.orgId, t.number),
    check("studio_invoices_number_when_issued", sql`${t.status} = 'draft' or (${t.number} is not null and ${t.snapshot} is not null)`),
  ],
);
