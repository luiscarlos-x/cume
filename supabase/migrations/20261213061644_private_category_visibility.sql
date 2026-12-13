-- Each member controls only their own suggestions. Historical records stay intact.
create table public.hidden_categories (
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  category_id uuid not null references public.categories(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(user_id,category_id)
);
create index hidden_categories_category_idx on public.hidden_categories(category_id);
alter table public.hidden_categories enable row level security;
revoke all on public.hidden_categories from public, anon, authenticated;
grant select, insert, delete on public.hidden_categories to authenticated;
create policy read_own_preferences on public.hidden_categories for select to authenticated
using (user_id = (select auth.uid()));
create policy hide_own_suggestion on public.hidden_categories for insert to authenticated
with check (user_id = (select auth.uid()) and exists (
  select 1 from public.categories c where c.id = category_id and (
    (c.household_id is null and c.owner_user_id = (select auth.uid()))
    or (c.household_id is not null and private.member_of(c.household_id))
  )
));
create policy restore_own_suggestion on public.hidden_categories for delete to authenticated
using (user_id = (select auth.uid()));
