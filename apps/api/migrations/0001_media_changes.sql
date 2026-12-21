CREATE TABLE IF NOT EXISTS media_change_state (
  media_type TEXT PRIMARY KEY CHECK (media_type IN ('movie', 'tv')),
  covered_through INTEGER NOT NULL,
  retained_from INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS media_changes (
  media_type TEXT NOT NULL CHECK (media_type IN ('movie', 'tv')),
  tmdb_id INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (media_type, tmdb_id, updated_at)
);

CREATE INDEX IF NOT EXISTS media_changes_lookup
  ON media_changes (media_type, updated_at, tmdb_id);
