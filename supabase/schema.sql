-- Exécuter une fois dans le SQL Editor du projet Supabase.
-- Un instantané transactionnel par utilisateur. Le modèle métier est typé et
-- normalisé en collections dans JSONB; les fichiers restent dans Storage privé.
create table public.libraries (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  generation uuid not null,
  revision integer not null default 1,
  updated_at timestamptz not null default now()
);
alter table public.libraries enable row level security;
revoke all on public.libraries from anon;
grant select, insert, update, delete on public.libraries to authenticated;
create policy "Own library" on public.libraries for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and (data->>'user_id') = (select auth.uid())::text);

create function public.save_library(payload jsonb, file_generation uuid, expected_revision integer)
returns integer language plpgsql security invoker set search_path = '' as $$
declare next_revision integer;
begin
  if auth.uid() is null or payload->>'user_id' is distinct from auth.uid()::text then
    raise exception 'Authentification requise';
  end if;
  if expected_revision is null then
    insert into public.libraries(user_id,data,generation) values(auth.uid(),payload,file_generation)
    on conflict do nothing returning revision into next_revision;
  else
    update public.libraries set data=payload,generation=file_generation,revision=revision+1,updated_at=now()
    where user_id=auth.uid() and revision=expected_revision returning revision into next_revision;
  end if;
  if next_revision is null then raise exception 'La copie cloud a changé. Récupérez-la avant de publier à nouveau.'; end if;
  return next_revision;
end; $$;
revoke all on function public.save_library(jsonb,uuid,integer) from public, anon;
grant execute on function public.save_library(jsonb,uuid,integer) to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('documents','documents',false,31457280,array['application/pdf','image/jpeg','image/png','image/webp','application/octet-stream']);
create policy "Own private files" on storage.objects for all to authenticated
using (bucket_id='documents' and (storage.foldername(name))[1]=(select auth.uid())::text)
with check (bucket_id='documents' and (storage.foldername(name))[1]=(select auth.uid())::text);
