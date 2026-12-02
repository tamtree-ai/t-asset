ALTER TABLE "studio_events" ADD COLUMN "session_id" uuid;--> statement-breakpoint
ALTER TABLE "studio_events" ADD COLUMN "ip" text;--> statement-breakpoint
ALTER TABLE "studio_events" ADD COLUMN "ua" text;--> statement-breakpoint
ALTER TABLE "studio_events" ADD CONSTRAINT "studio_events_session_id_studio_share_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."studio_share_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- Earlier sign-ins: the session the passcode opened was made a moment before its event, so they take that session's address.
WITH m AS (
	SELECT DISTINCT ON (e.id) e.id AS event_id, s.id AS session_id, s.ip, s.ua
	FROM "studio_events" e
	JOIN "studio_share_sessions" s ON s.share_id = e.share_id AND e.created_at >= s.created_at AND e.created_at < s.created_at + interval '10 seconds'
	WHERE e.type IN ('share.opened', 'reviewer.joined') AND e.session_id IS NULL
	ORDER BY e.id, e.created_at - s.created_at
)
UPDATE "studio_events" e SET session_id = m.session_id, ip = m.ip, ua = m.ua FROM m WHERE e.id = m.event_id;
