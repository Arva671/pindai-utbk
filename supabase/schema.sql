-- PindaiUTBK by Arva — Schema Supabase (Statistik Anonim + Riwayat Privat per Akun dengan RLS Ketat)

-- 1. Hapus tabel lama jika ada agar tidak ada data publik terbuka
drop table if exists public.scans;

-- 2. Tabel statistik anonim (HANYA angka total, tanpa isi soal/foto/chat)
create table if not exists public.stats (
  id integer primary key check (id = 1),
  total_solved bigint not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.stats (id, total_solved) values (1, 0) on conflict (id) do nothing;

alter table public.stats enable row level security;
drop policy if exists "stats_read_all" on public.stats;
create policy "stats_read_all" on public.stats for select to anon, authenticated using (true);
grant select on public.stats to anon, authenticated;

-- Fungsi aman untuk menambah penghitung statistik (+1) tanpa membuka izin UPDATE langsung
create or replace function public.increment_solved()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_total bigint;
begin
  update public.stats
     set total_solved = total_solved + 1,
         updated_at = now()
   where id = 1
  returning total_solved into new_total;
  return coalesce(new_total, 0);
end;
$$;
grant execute on function public.increment_solved() to anon, authenticated;

-- 3. Tabel riwayat privat per akun (HANYA aktif jika pengguna login)
create table if not exists public.user_scans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_type text not null check (source_type in ('camera', 'image', 'pdf', 'url')),
  source_title text default '',
  source_url text default '',
  preview_data text default '',
  answer_md text default '',
  error_msg text default '',
  status text not null check (status in ('answer', 'error')),
  reason text default '',
  messages jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists user_scans_uid_created_idx on public.user_scans (user_id, created_at desc);

alter table public.user_scans enable row level security;

drop policy if exists "user_scans_select_own" on public.user_scans;
create policy "user_scans_select_own" on public.user_scans
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "user_scans_insert_own" on public.user_scans;
create policy "user_scans_insert_own" on public.user_scans
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_scans_update_own" on public.user_scans;
create policy "user_scans_update_own" on public.user_scans
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "user_scans_delete_own" on public.user_scans;
create policy "user_scans_delete_own" on public.user_scans
  for delete to authenticated
  using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.user_scans to authenticated;
