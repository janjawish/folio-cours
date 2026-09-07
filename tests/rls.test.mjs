import test from 'node:test';
import assert from 'node:assert/strict';
import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
test('SQL : isolation de deux utilisateurs, accès anonyme refusé et conflit de version', async () => {
  const pg = new PGlite();
  try {
    await pg.exec(`create role anon;create role authenticated;create schema auth;create schema storage;
 create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema auth,storage to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key,name text,bucket_id text);alter table storage.objects enable row level security;
 grant select,insert,update,delete on storage.objects to authenticated;
 create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
 insert into auth.users values('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');`);
    await pg.exec(
      await readFile(
        new URL('../supabase/schema.sql', import.meta.url),
        'utf8',
      ),
    );
    await pg.exec(
      `set role authenticated;set request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';`,
    );
    const payload = JSON.stringify({
      version: 1,
      user_id: '11111111-1111-4111-8111-111111111111',
    });
    const save = () =>
      pg.query(
        'select public.save_library($1::jsonb,$2::uuid,$3::integer) revision',
        [payload, '33333333-3333-4333-8333-333333333333', null],
      );
    assert.equal((await save()).rows[0].revision, 1);
    await assert.rejects(save(), /copie cloud a changé/);
    await pg.exec(
      `insert into storage.objects values('44444444-4444-4444-8444-444444444444','11111111-1111-4111-8111-111111111111/file','documents');`,
    );
    await pg.exec(
      `set request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';`,
    );
    assert.equal(
      (await pg.query('select * from public.libraries')).rows.length,
      0,
    );
    assert.equal(
      (await pg.query('select * from storage.objects')).rows.length,
      0,
    );
    await assert.rejects(
      pg.query('select public.save_library($1::jsonb,$2::uuid,null)', [
        payload,
        '33333333-3333-4333-8333-333333333333',
      ]),
      /Authentification requise/,
    );
    await assert.rejects(
      pg.exec(
        `insert into storage.objects values('55555555-5555-4555-8555-555555555555','11111111-1111-4111-8111-111111111111/foreign','documents');`,
      ),
      /row-level security/,
    );
    await pg.exec('reset role;set role anon;');
    await assert.rejects(
      pg.query('select * from public.libraries'),
      /permission denied/,
    );
  } finally {
    await pg.close();
  }
});
