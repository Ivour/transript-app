-- Words the user wants recognized and spelled their way, sent to Soniox as
-- `context.terms` at every Start. Each account has its own list.

create table if not exists public.context_terms (
  id uuid default gen_random_uuid() primary key,
  -- Filled in by the database, the client sends only `term`.
  user_id uuid references auth.users(id) on delete cascade default auth.uid() not null,
  term text not null,
  created_at timestamp with time zone default now() not null
);

-- Since 2026-10-30 Supabase doesn't expose new tables to its API by itself.
grant select, insert, delete on public.context_terms to authenticated;

alter table public.context_terms enable row level security;

create policy "Users can manage their own context terms"
  on public.context_terms for all
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
