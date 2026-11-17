INSERT OR IGNORE INTO rooms(id,name,description,kind,visibility,created_at,updated_at)
SELECT id,title,description,'voice','public',created_at,created_at
FROM voice_rooms;
