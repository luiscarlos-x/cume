-- Change a transaction in place. Keep ownership, audit, and existing RLS policies.
CREATE OR REPLACE FUNCTION private.validate_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a public.accounts; c public.categories; target_category uuid;
begin
 if tg_op='UPDATE' then
  if new.id<>old.id or new.created_at<>old.created_at then raise exception 'Identidade imutável'; end if;
  if tg_table_name in ('accounts','categories') then
   if new.owner_user_id<>old.owner_user_id or new.household_id is distinct from old.household_id then raise exception 'Dono e âmbito imutáveis'; end if;
  end if;
 end if;
 if tg_table_name='transactions' then
  if tg_op='UPDATE' then
   if new.user_id is distinct from old.user_id then raise exception 'Identidade e autoria imutáveis'; end if;
   if new.scope is distinct from old.scope or new.household_id is distinct from old.household_id then
    if old.user_id is distinct from auth.uid()
       or (old.household_id is not null and not private.member_of(old.household_id))
       or (new.household_id is not null and not private.member_of(new.household_id))
    then raise exception 'Sem permissão para alterar o âmbito deste lançamento.'; end if;
    if old.scope = new.scope then raise exception 'Não é possível trocar diretamente entre casas.'; end if;
    if exists(select 1 from public.transaction_splits where transaction_id=old.id)
       or exists(select 1 from public.settlements where transaction_id=old.id and status<>'cancelled')
    then raise exception 'Lançamento com rateio ou reembolso ativo.'; end if;
   end if;
  end if;
  select * into a from public.accounts where id=new.account_id;
  if a.id is null or (
    (a.household_id is null and a.owner_user_id=auth.uid()) or
    (new.scope='household' and a.household_id=new.household_id and private.member_of(a.household_id))
  ) is not true then raise exception 'Conta não autorizada'; end if;
  if new.status='confirmed' and new.occurred_on>(now() at time zone 'America/Fortaleza')::date then raise exception 'Data futura: use previsto'; end if;
  select * into c from public.categories where id=new.category_id;
  -- Only the original personal category may be copied when explicitly retained on a move.
  if tg_op='UPDATE' and old.scope='personal' and new.scope='household'
     and new.household_id is not null and new.category_id=old.category_id
     and c.household_id is null and c.owner_user_id=auth.uid() and c.kind=new.kind then
   perform pg_advisory_xact_lock(hashtextextended('household-category:'||new.household_id::text||':'||c.kind||':'||lower(trim(c.name)),0));
   select id into target_category from public.categories
    where household_id=new.household_id and kind=c.kind and lower(trim(name))=lower(trim(c.name))
    order by created_at,id limit 1;
   if target_category is null then
    insert into public.categories(owner_user_id,household_id,name,kind)
    values(auth.uid(),new.household_id,c.name,c.kind) returning id into target_category;
   end if;
   new.category_id:=target_category;
   select * into c from public.categories where id=target_category;
  end if;
  -- Reuse a household label without sharing the personal transaction.
  if new.scope='personal' and c.household_id is not null and c.kind=new.kind and private.member_of(c.household_id) then
   perform pg_advisory_xact_lock(hashtextextended('personal-category:'||auth.uid()::text||':'||c.kind||':'||lower(trim(c.name)),0));
   select id into target_category from public.categories where owner_user_id=auth.uid() and household_id is null and kind=c.kind and lower(trim(name))=lower(trim(c.name)) order by created_at,id limit 1;
   if target_category is null then
    insert into public.categories(owner_user_id,household_id,name,kind) values(auth.uid(),null,c.name,c.kind) returning id into target_category;
   end if;
   new.category_id:=target_category;
   select * into c from public.categories where id=target_category;
  end if;
  if c.id is null or c.kind<>new.kind or (
    (new.scope='personal' and c.household_id is null and c.owner_user_id=auth.uid()) or
    (new.scope='household' and c.household_id=new.household_id and private.member_of(c.household_id))
  ) is not true then raise exception 'Categoria não autorizada'; end if;
  new.updated_at=now();
 elsif tg_table_name='accounts' then
  if new.opening_on>(now() at time zone 'America/Fortaleza')::date then raise exception 'Saldo inicial deve ter data atual ou passada'; end if;
  if tg_op='UPDATE' and (new.opening_on<>old.opening_on or new.opening_balance_cents<>old.opening_balance_cents) and exists(select 1 from public.transactions where account_id=old.id) then raise exception 'Saldo inicial bloqueado após lançamentos'; end if;
 elsif tg_table_name='categories' then
  if tg_op='UPDATE' and new.kind<>old.kind and exists(select 1 from public.transactions where category_id=old.id) then raise exception 'Tipo da categoria em uso'; end if;
 end if;
 return new;
end $function$
;
