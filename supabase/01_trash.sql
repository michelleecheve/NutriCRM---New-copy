-- =====================================================================
-- PAPELERA (trash) — NutriFlow CRM
-- Ejecutar completo en Supabase Dashboard > SQL Editor.
-- Es ADITIVO: no modifica ninguna tabla existente, solo agrega triggers
-- BEFORE DELETE que copian la fila borrada (como JSON) a public.trash.
-- Captura TAMBIÉN borrados en cascada (ON DELETE CASCADE) y borrados
-- hechos a mano desde SQL.
-- =====================================================================

-- 1) Tabla de papelera ------------------------------------------------
create table if not exists public.trash (
  id            uuid primary key default gen_random_uuid(),
  source_table  text        not null,
  row_id        text,
  row_data      jsonb       not null,
  owner_id      uuid,
  patient_id    uuid,
  evaluation_id uuid,
  deleted_at    timestamptz not null default now(),
  deleted_by    uuid
);

create index if not exists trash_owner_patient_idx
  on public.trash (owner_id, patient_id, deleted_at desc);
create index if not exists trash_evaluation_idx
  on public.trash (evaluation_id);

-- 2) RLS: cada nutricionista solo ve/borra lo suyo. Nadie inserta ni
--    edita desde el cliente (solo el trigger, que es SECURITY DEFINER).
alter table public.trash enable row level security;

drop policy if exists trash_select_own on public.trash;
create policy trash_select_own on public.trash
  for select to authenticated
  using (owner_id = auth.uid());

drop policy if exists trash_delete_own on public.trash;
create policy trash_delete_own on public.trash
  for delete to authenticated
  using (owner_id = auth.uid());

-- 3) Función del trigger ----------------------------------------------
create or replace function public.trash_capture()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  j jsonb := to_jsonb(OLD);
begin
  insert into public.trash
    (source_table, row_id, row_data, owner_id, patient_id, evaluation_id, deleted_by)
  values (
    TG_TABLE_NAME,
    j->>'id',
    j,
    coalesce(nullif(j->>'owner_id','')::uuid, auth.uid()),
    case when TG_TABLE_NAME = 'patients'
         then nullif(j->>'id','')::uuid
         else nullif(j->>'patient_id','')::uuid end,
    case when TG_TABLE_NAME = 'evaluations'
         then nullif(j->>'id','')::uuid
         else nullif(j->>'evaluation_id','')::uuid end,
    auth.uid()
  );
  return OLD;
end;
$$;

-- 4) Triggers en cada tabla con datos del usuario ---------------------
do $$
declare
  t text;
begin
  foreach t in array array[
    'patients',
    'evaluations',
    'measurements',
    'bioimpedancia_measurements',
    'dietary_evaluations',
    'somatotypes',
    'menus',
    'menu_templates',
    'menu_references',
    'menu_recommendations',
    'patient_digital_tracking',
    'patient_files',
    'appointments',
    'invoices'
  ] loop
    execute format('drop trigger if exists trg_trash_capture on public.%I', t);
    execute format(
      'create trigger trg_trash_capture before delete on public.%I
         for each row execute function public.trash_capture()', t);
  end loop;
end $$;

-- 5) Restaurar --------------------------------------------------------
-- Recibe los ids de filas de trash a restaurar. Reinserta primero
-- pacientes, luego evaluaciones y luego el resto (por las FKs).
-- SECURITY INVOKER: respeta las policies RLS normales del usuario.
-- Si la fila ya existe (mismo id) no la duplica.
-- Devuelve cuántas filas se restauraron.
create or replace function public.restore_trash(p_ids uuid[])
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  r record;
  n integer := 0;
  c integer;
begin
  for r in
    select *
    from public.trash
    where id = any(p_ids)
    order by case source_table
               when 'patients'    then 1
               when 'evaluations' then 2
               else 3
             end,
             deleted_at
  loop
    execute format(
      'insert into public.%I select * from jsonb_populate_record(null::public.%I, $1) on conflict do nothing',
      r.source_table, r.source_table
    ) using r.row_data;
    get diagnostics c = row_count;
    n := n + c;
    delete from public.trash where id = r.id;
  end loop;
  return n;
end;
$$;

grant execute on function public.restore_trash(uuid[]) to authenticated;

-- =====================================================================
-- PRUEBA (opcional, con datos de prueba, NO con un paciente real):
--   1. Crea un paciente de prueba en la app y bórralo.
--   2. select source_table, row_id, deleted_at from public.trash
--      order by deleted_at desc;     -- debe aparecer la fila
--   3. select public.restore_trash(array(
--        select id from public.trash where patient_id = '<uuid>'));
--
-- RECUPERAR A MANO con SQL (sin la app):
--   select source_table, row_data from public.trash
--   where patient_id = '<uuid del paciente>' order by deleted_at;
-- =====================================================================
