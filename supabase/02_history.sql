-- =====================================================================
-- HISTORIAL DE CAMBIOS (row_history) — NutriFlow CRM
-- Ejecutar completo en Supabase Dashboard > SQL Editor.
-- Es ADITIVO: no modifica tablas existentes ni sus datos. Solo agrega
-- triggers BEFORE UPDATE que guardan la versión ANTERIOR de la fila.
-- Guarda las últimas 20 versiones por fila (cambiar history_keep_versions).
-- Tablas cubiertas (solo clínicas, sin menús por ahora):
--   patients, evaluations, measurements, bioimpedancia_measurements,
--   dietary_evaluations
-- =====================================================================

-- 1) Tabla de historial -------------------------------------------------
create table if not exists public.row_history (
  id            uuid primary key default gen_random_uuid(),
  source_table  text        not null,
  row_id        text        not null,
  row_data      jsonb       not null,   -- versión ANTERIOR a la edición
  owner_id      uuid,
  patient_id    uuid,
  evaluation_id uuid,
  changed_at    timestamptz not null default now(),
  changed_by    uuid
);

create index if not exists row_history_row_idx
  on public.row_history (source_table, row_id, changed_at desc);
create index if not exists row_history_owner_patient_idx
  on public.row_history (owner_id, patient_id, changed_at desc);

-- 2) RLS: cada usuario solo ve lo suyo; el cliente no inserta ni borra ---
alter table public.row_history enable row level security;

drop policy if exists row_history_select_own on public.row_history;
create policy row_history_select_own on public.row_history
  for select to authenticated
  using (owner_id = auth.uid());

-- 3) Trigger: guarda la versión anterior y recorta a las últimas N -------
create or replace function public.history_capture()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  history_keep_versions constant integer := 20;   -- <<< cuántas versiones guardar por fila
  j_old jsonb := to_jsonb(OLD);
  j_new jsonb := to_jsonb(NEW);
begin
  -- Si el update no cambia nada, no ensucia el historial
  if j_old = j_new then
    return NEW;
  end if;

  insert into public.row_history
    (source_table, row_id, row_data, owner_id, patient_id, evaluation_id, changed_by)
  values (
    TG_TABLE_NAME,
    j_old->>'id',
    j_old,
    coalesce(nullif(j_old->>'owner_id','')::uuid, auth.uid()),
    case when TG_TABLE_NAME = 'patients'
         then nullif(j_old->>'id','')::uuid
         else nullif(j_old->>'patient_id','')::uuid end,
    case when TG_TABLE_NAME = 'evaluations'
         then nullif(j_old->>'id','')::uuid
         else nullif(j_old->>'evaluation_id','')::uuid end,
    auth.uid()
  );

  -- Conserva solo las últimas N versiones de ESTA fila
  delete from public.row_history
  where source_table = TG_TABLE_NAME
    and row_id = j_old->>'id'
    and id not in (
      select id from public.row_history
      where source_table = TG_TABLE_NAME
        and row_id = j_old->>'id'
      order by changed_at desc
      limit history_keep_versions
    );

  return NEW;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array[
    'patients',
    'evaluations',
    'measurements',
    'bioimpedancia_measurements',
    'dietary_evaluations'
  ] loop
    execute format('drop trigger if exists trg_history_capture on public.%I', t);
    execute format(
      'create trigger trg_history_capture before update on public.%I
         for each row execute function public.history_capture()', t);
  end loop;
end $$;

-- 4) Restaurar una versión ----------------------------------------------
-- Pone la fila actual como estaba en esa versión. El propio UPDATE dispara
-- el trigger, así que la versión que se sobrescribe queda en el historial
-- (se puede deshacer). SECURITY INVOKER: respeta RLS del usuario.
create or replace function public.restore_history_version(p_id uuid)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  h record;
  setlist text;
  n integer;
begin
  select * into h from public.row_history where id = p_id;
  if not found then
    raise exception 'La versión ya no existe en el historial.';
  end if;

  if h.source_table not in (
    'patients','evaluations','measurements','bioimpedancia_measurements',
    'dietary_evaluations'
  ) then
    raise exception 'Tabla no soportada: %', h.source_table;
  end if;

  select string_agg(format('%I = r.%I', column_name, column_name), ', ')
    into setlist
  from information_schema.columns
  where table_schema = 'public'
    and table_name = h.source_table
    and column_name <> 'id'
    and is_generated = 'NEVER';

  execute format(
    'update public.%I t set %s from jsonb_populate_record(null::public.%I, $1) r where t.id = $2::uuid',
    h.source_table, setlist, h.source_table
  ) using h.row_data, h.row_id;

  get diagnostics n = row_count;
  if n = 0 then
    raise exception 'La fila ya no existe. Si fue eliminada, restáurala desde la pestaña Eliminados.';
  end if;
end;
$$;

grant execute on function public.restore_history_version(uuid) to authenticated;

-- =====================================================================
-- PRUEBA: edita el nombre de un paciente de PRUEBA en la app y luego
--   select source_table, changed_at from public.row_history
--   order by changed_at desc limit 5;
-- RECUPERAR A MANO con SQL:
--   select changed_at, row_data from public.row_history
--   where source_table = 'measurements' and row_id = '<uuid>'
--   order by changed_at desc;
-- =====================================================================
