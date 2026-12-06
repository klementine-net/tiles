-- One row per shared copy. Nothing about who shared it: no address, no account.
CREATE TABLE tiles (
	token TEXT PRIMARY KEY,
	kind TEXT NOT NULL,
	title TEXT NOT NULL,
	size INTEGER NOT NULL,
	-- When the copy was made: the first time, or when it was last updated.
	made_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL,
	-- SHA-256 of the key that updates and deletes it; the key itself is only in the Tiles that shared it.
	key_hash TEXT NOT NULL
);
CREATE INDEX tiles_expires_at ON tiles (expires_at);

-- What people reported, until it is dealt with (scripts/shared.mjs).
CREATE TABLE reports (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	token TEXT NOT NULL,
	title TEXT NOT NULL,
	reason TEXT NOT NULL,
	note TEXT NOT NULL,
	contact TEXT NOT NULL,
	created_at INTEGER NOT NULL
);

-- `sharing` = `off` takes no new copies; what is there can still be opened.
CREATE TABLE settings (
	key TEXT PRIMARY KEY,
	value TEXT NOT NULL
);
