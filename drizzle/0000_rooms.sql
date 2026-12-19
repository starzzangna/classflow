CREATE TABLE classes (
 id TEXT PRIMARY KEY,
 revision INTEGER NOT NULL,
 expires INTEGER NOT NULL,
 payload TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX classes_expiry ON classes(expires);
