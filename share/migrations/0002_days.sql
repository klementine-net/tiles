-- The daily limit (src/server/limit.ts): how often the copies were used, by everyone together.
CREATE TABLE days (
	-- As in 2026-12-03, in UTC.
	day TEXT PRIMARY KEY,
	uses INTEGER NOT NULL
);
