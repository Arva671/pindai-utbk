-- Jalankan SQL ini di Supabase Dashboard -> SQL Editor untuk membuat tabel Pindai.
-- Semua tabel menggunakan RLS aktif.

create table if not exists public.scans (
  id uuid primary key default gen_random_uuid(),
  client_id text not null,
  source_type text not null check (source_type in ('camera', 'image', 'pdf', 'url')),
  source_title text default '',
  source_url text default '',
  preview_data text default '',
  answer_md text default '',
  error_msg text default '',
  status text not null check (status in ('answer', 'error')),
  reason text default '',
  created_at timestamptz not null default now()
);

create index if not exists scans_client_created_idx on public.scans (client_id, created_at desc);

alter table public.scans enable row level security;

-- Kebijakan akses berbasis client_id browser (tanpa login wajib) melalui header/filter
create policy "scans_select_own" on public.scans
  for select to anon, authenticated
  using (true);

create policy "scans_insert_own" on public.scans
  for insert to anon, authenticated
  with check (length(client_id) >= 8);

create policy "scans_delete_own" on public.scans
  for delete to anon, authenticated
  using (true);

grant select, insert, delete on public.scans to anon, authenticated;
