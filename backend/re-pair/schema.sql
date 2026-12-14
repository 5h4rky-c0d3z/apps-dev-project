PRAGMA foreign_keys=ON;
CREATE TABLE IF NOT EXISTS users (
 id INTEGER PRIMARY KEY, role TEXT NOT NULL CHECK(role IN ('client','provider','admin')),
 name TEXT NOT NULL, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, phone TEXT DEFAULT '',
 address TEXT DEFAULT '', suspended_until TEXT, created TEXT NOT NULL, last_seen TEXT, prefs TEXT NOT NULL DEFAULT '{}', avatar TEXT, suspension_reason TEXT, bio TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS sessions (
 id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS providers (
 user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, name TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending', reason TEXT DEFAULT '', type TEXT DEFAULT 'shop',
 description TEXT DEFAULT '', address TEXT DEFAULT '', lat REAL, lng REAL, categories TEXT DEFAULT '[]',
 tags TEXT DEFAULT '', employees TEXT DEFAULT '', photos TEXT DEFAULT '[]', available INTEGER DEFAULT 1,
 distress INTEGER DEFAULT 1, submitted INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS assets (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 category TEXT NOT NULL, item TEXT NOT NULL, brand TEXT NOT NULL, model TEXT NOT NULL, description TEXT NOT NULL, other_item TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS requests (
 id INTEGER PRIMARY KEY, client INTEGER NOT NULL REFERENCES users(id), kind TEXT NOT NULL CHECK(kind IN ('vehicle','hardware','distress')),
 item TEXT NOT NULL, brand TEXT NOT NULL, model TEXT NOT NULL, tag TEXT NOT NULL, problem TEXT NOT NULL,
 address TEXT NOT NULL, lat REAL, lng REAL, photo TEXT, created TEXT NOT NULL, day TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'open', claimed_by INTEGER REFERENCES providers(user_id),
 client_token TEXT, other_item TEXT NOT NULL DEFAULT '', item_description TEXT NOT NULL DEFAULT '',
 ranking TEXT NOT NULL DEFAULT '[]', extra_photos TEXT NOT NULL DEFAULT '[]', UNIQUE(client,client_token)
);
CREATE INDEX IF NOT EXISTS request_quota ON requests(client,kind,day);
CREATE TABLE IF NOT EXISTS recipients (
 request_id INTEGER NOT NULL REFERENCES requests(id), provider INTEGER NOT NULL REFERENCES providers(user_id),
 status TEXT NOT NULL DEFAULT 'pending', accepted TEXT, PRIMARY KEY(request_id,provider)
);
CREATE TABLE IF NOT EXISTS chats (
 id INTEGER PRIMARY KEY, client INTEGER NOT NULL REFERENCES users(id), provider INTEGER NOT NULL REFERENCES providers(user_id),
 UNIQUE(client,provider)
);
CREATE TABLE IF NOT EXISTS messages (
 id INTEGER PRIMARY KEY, chat_id INTEGER NOT NULL REFERENCES chats(id), sender INTEGER REFERENCES users(id),
 body TEXT NOT NULL, created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reviews (
 id INTEGER PRIMARY KEY, client INTEGER NOT NULL REFERENCES users(id), provider INTEGER NOT NULL REFERENCES providers(user_id),
 request_id INTEGER REFERENCES requests(id), rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
 body TEXT NOT NULL, photos TEXT NOT NULL DEFAULT '[]', created TEXT NOT NULL, updated_at TEXT
);
CREATE TABLE IF NOT EXISTS review_edits (
 id INTEGER PRIMARY KEY, review_id INTEGER NOT NULL REFERENCES reviews(id),
 client INTEGER NOT NULL REFERENCES users(id), day TEXT NOT NULL, created TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reports (
 id INTEGER PRIMARY KEY, reporter INTEGER NOT NULL REFERENCES users(id), target INTEGER NOT NULL REFERENCES users(id),
 chat_id INTEGER REFERENCES chats(id), review_id INTEGER REFERENCES reviews(id), request_id INTEGER REFERENCES requests(id),
 reason TEXT NOT NULL, photos TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'open',
 resolution TEXT, resolution_reason TEXT, resolved_by INTEGER REFERENCES users(id), created TEXT NOT NULL, resolved TEXT
);
CREATE TABLE IF NOT EXISTS notifications (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 body TEXT NOT NULL, href TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL,
 actor INTEGER, name_source TEXT, detail TEXT, category TEXT, request_ref INTEGER, report_ref INTEGER
);
CREATE TABLE IF NOT EXISTS audit (
 id INTEGER PRIMARY KEY, admin_id INTEGER NOT NULL REFERENCES users(id), action TEXT NOT NULL, details TEXT NOT NULL, created TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_names (
 id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL, changed_at TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS remember_user_name AFTER UPDATE OF name ON users
WHEN OLD.name<>NEW.name
BEGIN
 INSERT INTO user_names (user_id,name,changed_at) VALUES(OLD.id,OLD.name,strftime('%Y-%m-%dT%H:%M:%fZ','now'));
END;
