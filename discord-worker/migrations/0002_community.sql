CREATE INDEX IF NOT EXISTS forum_topics_author_time ON forum_topics(author_uid,created_at);
CREATE TABLE IF NOT EXISTS forum_chat (seq INTEGER PRIMARY KEY AUTOINCREMENT,id TEXT NOT NULL UNIQUE,text TEXT NOT NULL,author_uid TEXT NOT NULL,author_name TEXT NOT NULL,created_at INTEGER NOT NULL,hidden INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS forum_chat_feed ON forum_chat(hidden,seq);
CREATE TABLE IF NOT EXISTS forum_reports (id TEXT PRIMARY KEY,target_id TEXT NOT NULL,kind TEXT NOT NULL,reporter_uid TEXT NOT NULL,reason TEXT NOT NULL,created_at INTEGER NOT NULL,resolved INTEGER NOT NULL DEFAULT 0,UNIQUE(target_id,kind,reporter_uid));
