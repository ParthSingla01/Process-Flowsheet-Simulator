ALTER TABLE flowsheets
    ADD COLUMN name TEXT,
    ADD COLUMN is_example BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE flowsheets
SET name = 'Flowsheet ' || LEFT(id::text, 8)
WHERE name IS NULL;

ALTER TABLE flowsheets
    ALTER COLUMN name SET NOT NULL;

ALTER TABLE flowsheets
    ADD CONSTRAINT flowsheets_name_length_check
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 80);
