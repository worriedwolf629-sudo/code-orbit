-- ==============================================================================
-- CodeOrbit Notes Academic Knowledge Vault Migration (Backwards-Compatible)
-- Run in Supabase SQL Editor AFTER supabase-schema.sql.
-- Safe: uses IF NOT EXISTS and never drops existing tables or data.
-- ==============================================================================

-- 1. Note Subjects (independent of coding snippet subjects, optional link)
create table if not exists public.note_subjects (
    id text primary key,
    user_id uuid references auth.users(id) on delete cascade default auth.uid() not null,
    name text not null,
    description text default '',
    color text default '#D9FF80',
    linked_code_subject_id text default null,
    sort_order integer default 0 not null,
    created_at timestamptz default now() not null,
    updated_at timestamptz default now() not null,
    deleted_at timestamptz default null
);

-- 2. Note Chapters (ordered inside a note_subject)
create table if not exists public.note_chapters (
    id text primary key,
    user_id uuid references auth.users(id) on delete cascade default auth.uid() not null,
    subject_id text not null references public.note_subjects(id) on delete cascade,
    name text not null,
    sort_order integer default 0 not null,
    created_at timestamptz default now() not null,
    updated_at timestamptz default now() not null,
    deleted_at timestamptz default null
);

-- 3. Individual Notes (structured Tiptap/ProseMirror JSON content)
create table if not exists public.notes (
    id text primary key,
    user_id uuid references auth.users(id) on delete cascade default auth.uid() not null,
    subject_id text not null references public.note_subjects(id) on delete cascade,
    chapter_id text not null references public.note_chapters(id) on delete cascade,
    title text not null default 'Untitled Note',
    content_json jsonb not null default '{"type":"doc","content":[{"type":"paragraph"}]}'::jsonb,
    plain_preview text default '',
    tags text[] default '{}',
    sort_order integer default 0 not null,
    is_pinned boolean default false not null,
    is_starred boolean default false not null,
    last_opened_at timestamptz default null,
    created_at timestamptz default now() not null,
    updated_at timestamptz default now() not null,
    deleted_at timestamptz default null
);

-- 4. Attachment Metadata (binary images stored in private Storage bucket)
create table if not exists public.note_attachments (
    id text primary key,
    user_id uuid references auth.users(id) on delete cascade default auth.uid() not null,
    note_id text not null references public.notes(id) on delete cascade,
    mime_type text not null,
    byte_size integer not null default 0,
    width integer default null,
    height integer default null,
    storage_path text not null,
    created_at timestamptz default now() not null,
    updated_at timestamptz default now() not null,
    deleted_at timestamptz default null
);

-- 5. Indexes
create index if not exists idx_note_subjects_user_updated on public.note_subjects (user_id, updated_at);
create index if not exists idx_note_chapters_user_subject on public.note_chapters (user_id, subject_id, deleted_at);
create index if not exists idx_notes_user_chapter on public.notes (user_id, chapter_id, deleted_at);
create index if not exists idx_notes_user_updated on public.notes (user_id, updated_at);
create index if not exists idx_note_attachments_user_note on public.note_attachments (user_id, note_id, deleted_at);

-- 6. updated_at Triggers (reuses public.handle_updated_at from supabase-schema.sql)
drop trigger if exists set_note_subjects_updated_at on public.note_subjects;
create trigger set_note_subjects_updated_at
    before update on public.note_subjects
    for each row execute function public.handle_updated_at();

drop trigger if exists set_note_chapters_updated_at on public.note_chapters;
create trigger set_note_chapters_updated_at
    before update on public.note_chapters
    for each row execute function public.handle_updated_at();

drop trigger if exists set_notes_updated_at on public.notes;
create trigger set_notes_updated_at
    before update on public.notes
    for each row execute function public.handle_updated_at();

drop trigger if exists set_note_attachments_updated_at on public.note_attachments;
create trigger set_note_attachments_updated_at
    before update on public.note_attachments
    for each row execute function public.handle_updated_at();

-- 7. Row Level Security (strict owner isolation)
alter table public.note_subjects enable row level security;
alter table public.note_chapters enable row level security;
alter table public.notes enable row level security;
alter table public.note_attachments enable row level security;

-- note_subjects
drop policy if exists "note_subjects_select_own" on public.note_subjects;
create policy "note_subjects_select_own" on public.note_subjects for select using (auth.uid() = user_id);
drop policy if exists "note_subjects_insert_own" on public.note_subjects;
create policy "note_subjects_insert_own" on public.note_subjects for insert with check (auth.uid() = user_id);
drop policy if exists "note_subjects_update_own" on public.note_subjects;
create policy "note_subjects_update_own" on public.note_subjects for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "note_subjects_delete_own" on public.note_subjects;
create policy "note_subjects_delete_own" on public.note_subjects for delete using (auth.uid() = user_id);

-- note_chapters
drop policy if exists "note_chapters_select_own" on public.note_chapters;
create policy "note_chapters_select_own" on public.note_chapters for select using (auth.uid() = user_id);
drop policy if exists "note_chapters_insert_own" on public.note_chapters;
create policy "note_chapters_insert_own" on public.note_chapters for insert with check (auth.uid() = user_id);
drop policy if exists "note_chapters_update_own" on public.note_chapters;
create policy "note_chapters_update_own" on public.note_chapters for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "note_chapters_delete_own" on public.note_chapters;
create policy "note_chapters_delete_own" on public.note_chapters for delete using (auth.uid() = user_id);

-- notes
drop policy if exists "notes_select_own" on public.notes;
create policy "notes_select_own" on public.notes for select using (auth.uid() = user_id);
drop policy if exists "notes_insert_own" on public.notes;
create policy "notes_insert_own" on public.notes for insert with check (auth.uid() = user_id);
drop policy if exists "notes_update_own" on public.notes;
create policy "notes_update_own" on public.notes for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "notes_delete_own" on public.notes;
create policy "notes_delete_own" on public.notes for delete using (auth.uid() = user_id);

-- note_attachments
drop policy if exists "note_attachments_select_own" on public.note_attachments;
create policy "note_attachments_select_own" on public.note_attachments for select using (auth.uid() = user_id);
drop policy if exists "note_attachments_insert_own" on public.note_attachments;
create policy "note_attachments_insert_own" on public.note_attachments for insert with check (auth.uid() = user_id);
drop policy if exists "note_attachments_update_own" on public.note_attachments;
create policy "note_attachments_update_own" on public.note_attachments for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "note_attachments_delete_own" on public.note_attachments;
create policy "note_attachments_delete_own" on public.note_attachments for delete using (auth.uid() = user_id);

-- 8. Private Storage Bucket for note images/diagrams (max 10 MB, image MIMEs only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'note-attachments',
    'note-attachments',
    false,
    10485760,
    array['image/png', 'image/jpeg', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

-- Private Storage RLS: users can only read/write inside `<auth.uid()>/...`
drop policy if exists "note_attachments_storage_select" on storage.objects;
create policy "note_attachments_storage_select" on storage.objects
    for select using (
        bucket_id = 'note-attachments'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists "note_attachments_storage_insert" on storage.objects;
create policy "note_attachments_storage_insert" on storage.objects
    for insert with check (
        bucket_id = 'note-attachments'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists "note_attachments_storage_update" on storage.objects;
create policy "note_attachments_storage_update" on storage.objects
    for update using (
        bucket_id = 'note-attachments'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists "note_attachments_storage_delete" on storage.objects;
create policy "note_attachments_storage_delete" on storage.objects
    for delete using (
        bucket_id = 'note-attachments'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

-- 9. Realtime replication (ignore error if already added)
do $$
begin
    alter publication supabase_realtime add table public.note_subjects;
exception when duplicate_object then null; end $$;
do $$
begin
    alter publication supabase_realtime add table public.note_chapters;
exception when duplicate_object then null; end $$;
do $$
begin
    alter publication supabase_realtime add table public.notes;
exception when duplicate_object then null; end $$;
