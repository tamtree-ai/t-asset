ALTER TABLE "studio_shares" ALTER COLUMN "watermark" SET DEFAULT false;--> statement-breakpoint
-- Studios render their own watermarks into what they upload: every existing link shows the clean preview from now on.
UPDATE "studio_shares" SET "watermark" = false WHERE "watermark";
