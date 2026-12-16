CREATE TABLE nubia_links(hash TEXT PRIMARY KEY CHECK(length(hash)=64),role TEXT NOT NULL CHECK(role IN ('admin','editor'))) STRICT;
CREATE TABLE nubia_sessions(hash TEXT PRIMARY KEY,link TEXT NOT NULL REFERENCES nubia_links(hash) ON DELETE CASCADE,expires INTEGER NOT NULL) STRICT;
CREATE TABLE nubia_revision(id INTEGER PRIMARY KEY CHECK(id=1),rev INTEGER NOT NULL CHECK(rev>=0)) STRICT;
INSERT INTO nubia_revision VALUES(1,0);
CREATE TABLE nubia_data(
 kind TEXT NOT NULL CHECK(kind IN ('rows','rules','finance','goals','waitlist','history','receipt')),
 id TEXT NOT NULL,
 doc TEXT NOT NULL CHECK(json_valid(doc) AND json_extract(doc,'$.id') IS id),
 PRIMARY KEY(kind,id)
) STRICT;
CREATE UNIQUE INDEX nubia_slot ON nubia_data(json_extract(doc,'$.day'),json_extract(doc,'$.time'))
 WHERE kind='rows' AND json_extract(doc,'$.deleted_at') IS NULL AND json_extract(doc,'$.status')!='cancelled' AND trim(json_extract(doc,'$.name'))!='';
CREATE INDEX nubia_history ON nubia_data(json_extract(doc,'$.appointment_id')) WHERE kind='history';
CREATE TABLE nubia_backup(day TEXT NOT NULL,kind TEXT NOT NULL,id TEXT NOT NULL,doc TEXT NOT NULL,PRIMARY KEY(day,kind,id)) STRICT;
