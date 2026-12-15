-- Phase 26.1 / 26.2 staging-only account deletion audit.
-- READ-ONLY: SELECTs and a DO block that emits NOTICE messages only.
-- Run ONLY against the SportSmack STAGING PostgreSQL database.
-- This script never changes rows, schema, sequences, or database settings.
-- It reports only the two explicitly approved disposable test accounts.
--
-- Suggested invocation from a staging PostgreSQL psql session:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f phase26-staging-fk-audit.sql
--
-- Do not run against production.

\echo '=== Phase 26 staging FK inventory: direct references to User ==='

SELECT
  child_ns.nspname AS child_schema,
  child.relname AS child_table,
  child_col.attname AS child_column,
  parent.relname AS parent_table,
  parent_col.attname AS parent_column,
  CASE con.confdeltype
    WHEN 'a' THEN 'NO ACTION'
    WHEN 'r' THEN 'RESTRICT'
    WHEN 'c' THEN 'CASCADE'
    WHEN 'n' THEN 'SET NULL'
    WHEN 'd' THEN 'SET DEFAULT'
    ELSE con.confdeltype::text
  END AS on_delete
FROM pg_constraint con
JOIN pg_class child ON child.oid = con.conrelid
JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
JOIN pg_class parent ON parent.oid = con.confrelid
JOIN pg_attribute child_col
  ON child_col.attrelid = child.oid
 AND child_col.attnum = con.conkey[1]
JOIN pg_attribute parent_col
  ON parent_col.attrelid = parent.oid
 AND parent_col.attnum = con.confkey[1]
WHERE con.contype = 'f'
  AND con.confrelid = 'public."User"'::regclass
ORDER BY child_ns.nspname, child.relname, child_col.attname;

\echo '=== Phase 26 staging FK inventory: complete public-schema FK graph ==='

SELECT
  child_ns.nspname AS child_schema,
  child.relname AS child_table,
  array_agg(child_col.attname ORDER BY key_col.ordinality) AS child_columns,
  parent_ns.nspname AS parent_schema,
  parent.relname AS parent_table,
  array_agg(parent_col.attname ORDER BY key_col.ordinality) AS parent_columns,
  CASE con.confdeltype
    WHEN 'a' THEN 'NO ACTION'
    WHEN 'r' THEN 'RESTRICT'
    WHEN 'c' THEN 'CASCADE'
    WHEN 'n' THEN 'SET NULL'
    WHEN 'd' THEN 'SET DEFAULT'
    ELSE con.confdeltype::text
  END AS on_delete
FROM pg_constraint con
JOIN pg_class child ON child.oid = con.conrelid
JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
JOIN pg_class parent ON parent.oid = con.confrelid
JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
JOIN LATERAL unnest(con.conkey, con.confkey) WITH ORDINALITY
  AS key_col(child_attnum, parent_attnum, ordinality) ON true
JOIN pg_attribute child_col
  ON child_col.attrelid = child.oid
 AND child_col.attnum = key_col.child_attnum
JOIN pg_attribute parent_col
  ON parent_col.attrelid = parent.oid
 AND parent_col.attnum = key_col.parent_attnum
WHERE con.contype = 'f'
  AND child_ns.nspname = 'public'
GROUP BY child_ns.nspname, child.relname, parent_ns.nspname,
         parent.relname, con.confdeltype
ORDER BY child.relname, parent.relname;

\echo '=== Approved disposable staging account IDs only ==='

SELECT id, username
FROM public."User"
WHERE username IN ('thor', 'trtest1')
ORDER BY username;

\echo '=== Direct User-reference row counts for thor and trtest1 ==='

DO $phase26$
DECLARE
  target RECORD;
  fk RECORD;
  row_count BIGINT;
BEGIN
  FOR target IN
    SELECT id, username
    FROM public."User"
    WHERE username IN ('thor', 'trtest1')
    ORDER BY username
  LOOP
    RAISE NOTICE 'ACCOUNT username=% id=%', target.username, target.id;

    FOR fk IN
      SELECT child_ns.nspname AS schema_name,
             child.relname AS table_name,
             child_col.attname AS column_name
      FROM pg_constraint con
      JOIN pg_class child ON child.oid = con.conrelid
      JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
      JOIN pg_attribute child_col
        ON child_col.attrelid = child.oid
       AND child_col.attnum = con.conkey[1]
      WHERE con.contype = 'f'
        AND con.confrelid = 'public."User"'::regclass
        AND child_ns.nspname = 'public'
      ORDER BY child.relname, child_col.attname
    LOOP
      EXECUTE format(
        'SELECT count(*) FROM %I.%I WHERE %I = $1',
        fk.schema_name, fk.table_name, fk.column_name
      ) INTO row_count USING target.id;

      RAISE NOTICE '  %.% column %: % rows',
        fk.schema_name, fk.table_name, fk.column_name, row_count;
    END LOOP;
  END LOOP;
END
$phase26$;

\echo '=== Authored-content and media reference counts for approved targets ==='

SELECT
  u.username,
  u.id,
  (SELECT count(*) FROM public."Post" p WHERE p.user_id = u.id) AS authored_posts,
  (SELECT count(*) FROM public."Comment" c WHERE c.user_id = u.id) AS authored_comments,
  (SELECT count(*) FROM public."GameMessage" gm WHERE gm."userId" = u.id) AS authored_game_messages,
  (SELECT count(*) FROM public."Post" p WHERE p.user_id = u.id AND p.image_url IS NOT NULL) AS post_images,
  (SELECT count(*) FROM public."User" profile WHERE profile.id = u.id AND profile.profile_pic IS NOT NULL) AS profile_images,
  (SELECT count(*) FROM public."FantasyLeague" fl WHERE fl."ownerId" = u.id) AS owned_fantasy_leagues,
  (SELECT count(*) FROM public."FantasyTeam" ft WHERE ft."userId" = u.id) AS fantasy_teams,
  (SELECT count(*) FROM public."BracketLeague" bl WHERE bl."ownerId" = u.id) AS owned_bracket_leagues,
  (SELECT count(*) FROM public."BracketPick" bp WHERE bp."userId" = u.id) AS bracket_picks
FROM public."User" u
WHERE u.username IN ('thor', 'trtest1')
ORDER BY u.username;

\echo '=== End of read-only Phase 26 audit ==='
