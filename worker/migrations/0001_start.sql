-- No name or email is kept: `google` is Google's id for the person.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  google TEXT NOT NULL UNIQUE,
  rev INTEGER NOT NULL DEFAULT 0 -- goes up by one with every change
);
CREATE TABLE sessions (
  hash TEXT PRIMARY KEY, -- SHA-256 of the token, so a leaked table opens no account
  user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user);
CREATE TABLE records (
  user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  rev INTEGER NOT NULL,
  size INTEGER NOT NULL,
  data TEXT, -- the record as JSON, or NULL once it is deleted
  PRIMARY KEY (user, kind, id)
);
CREATE INDEX records_rev ON records(user, rev);
