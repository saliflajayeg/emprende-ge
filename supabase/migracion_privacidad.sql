-- =====================================================================
--  PRIVACIDAD (A + C + transparencia)
--  Ejecutar UNA vez en Supabase → SQL Editor, ANTES de publicar la app.
--
--  A) El administrador de GEmprende deja de poder leer los datos internos de
--     cada negocio (movimientos con su descripción, clientes, facturas, fichas…).
--     Solo recibe TOTALES por negocio y mes, a través de admin_business_stats().
--  C) Estadísticas del país anónimas por sector: admin_sector_stats(), que solo
--     devuelve grupos con 5 negocios o más (nadie puede ser identificado).
--  +) delete_my_account(): el usuario puede borrar su cuenta y sus negocios.
-- =====================================================================

-- ---------- A) Quitar la lectura total del admin ----------
-- Borra SOLO las políticas "<tabla>_admin" cuya condición es únicamente is_admin()
-- en las tablas de datos. businesses y members se mantienen (nombre del negocio,
-- tipo y nº de personas, para poder dar apoyo).
do $$
declare r record;
begin
  for r in
    select policyname, tablename from pg_policies
    where schemaname = 'public'
      and tablename not in ('businesses', 'members', 'admins', 'invites')
      and policyname like '%\_admin'
      and replace(replace(replace(qual, '(', ''), ')', ''), ' ', '') = 'is_admin'
  loop
    execute format('drop policy if exists %I on public.%I', r.policyname, r.tablename);
    raise notice 'Quitada política % en %', r.policyname, r.tablename;
  end loop;
end $$;

-- Totales por negocio y mes (sin descripciones, clientes ni importes sueltos).
create or replace function admin_business_stats()
returns table (
  business_id uuid, month text,
  income numeric, expense numeric, pending_in numeric,
  movements bigint, invoices bigint, last_activity date
)
language plpgsql security definer stable set search_path = public as $$
begin
  if not is_admin() then raise exception 'Solo administradores'; end if;
  return query
    with tx as (
      select t.business_id as bid, to_char(t.date, 'YYYY-MM') as ym,
             coalesce(sum(t.amount) filter (where t.kind = 'income'), 0) as inc,
             coalesce(sum(t.amount) filter (where t.kind = 'expense'), 0) as exp,
             coalesce(sum(t.amount) filter (where t.kind = 'income' and t.status = 'pending'), 0) as pend,
             count(*) as n, max(t.date) as last
      from transactions t group by 1, 2
    ), inv as (
      select i.business_id as bid, to_char(i.date, 'YYYY-MM') as ym, count(*) as n
      from invoices i where i.doc_type <> 'quote' group by 1, 2
    )
    select coalesce(tx.bid, inv.bid), coalesce(tx.ym, inv.ym),
           coalesce(tx.inc, 0), coalesce(tx.exp, 0), coalesce(tx.pend, 0),
           coalesce(tx.n, 0), coalesce(inv.n, 0), tx.last
    from tx full outer join inv on inv.bid = tx.bid and inv.ym = tx.ym;
end $$;

-- ---------- C) Estadísticas anónimas por sector ----------
-- Medias por tipo de negocio y mes. Un grupo con menos de 5 negocios NO se
-- devuelve (el mínimo de 5 no se puede bajar desde la app).
create or replace function admin_sector_stats(p_min int default 5)
returns table (
  sector text, month text, businesses bigint,
  avg_income numeric, avg_expense numeric, avg_net numeric,
  pct_losing numeric, total_income numeric
)
language plpgsql security definer stable set search_path = public as $$
declare k int := greatest(coalesce(p_min, 5), 5);
begin
  if not is_admin() then raise exception 'Solo administradores'; end if;
  return query
    with per_biz as (
      select t.business_id as bid, to_char(t.date, 'YYYY-MM') as ym,
             coalesce(sum(t.amount) filter (where t.kind = 'income'), 0) as inc,
             coalesce(sum(t.amount) filter (where t.kind = 'expense'), 0) as exp
      from transactions t group by 1, 2
    )
    select coalesce(nullif(b.business_type, ''), 'other'), p.ym, count(*),
           round(avg(p.inc)), round(avg(p.exp)), round(avg(p.inc - p.exp)),
           round(100.0 * count(*) filter (where p.exp > p.inc) / count(*), 1),
           sum(p.inc)
    from per_biz p join businesses b on b.id = p.bid
    group by 1, 2
    having count(*) >= k;
end $$;

revoke all on function admin_business_stats() from public, anon;
revoke all on function admin_sector_stats(int) from public, anon;
grant execute on function admin_business_stats() to authenticated;
grant execute on function admin_sector_stats(int) to authenticated;

-- ---------- Borrar mi cuenta ----------
-- Borra al usuario; por "on delete cascade" se borran también los negocios de
-- los que es dueño (con todos sus datos) y su pertenencia a otros negocios.
create or replace function delete_my_account()
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'No has iniciado sesión'; end if;
  delete from auth.users where id = auth.uid();
end $$;
revoke all on function delete_my_account() from public, anon;
grant execute on function delete_my_account() to authenticated;
