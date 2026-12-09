create or replace function public.colonia_2027_periodos_solapados(periodo_value text)
returns text[]
language sql
immutable
as $$
  select case periodo_value
    when 'enero' then array['enero_1', 'enero_2']::text[]
    when 'enero_primera_quincena' then array['enero_1']::text[]
    when 'enero_segunda_quincena' then array['enero_2']::text[]
    when 'febrero' then array['febrero_1', 'febrero_2']::text[]
    when 'febrero_primera_quincena' then array['febrero_1']::text[]
    when 'febrero_segunda_quincena' then array['febrero_2']::text[]
    when 'ambos' then array['enero_1', 'enero_2', 'febrero_1', 'febrero_2']::text[]
    else array[]::text[]
  end;
$$;

create or replace function public.validar_cupo_colonia_2027()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  periodo_parcial text;
  cantidad integer;
begin
  if new.estado = 'baja' then
    return new;
  end if;

  -- Serializa las inscripciones del mismo turno para evitar que dos envíos
  -- simultáneos superen el cupo.
  perform pg_advisory_xact_lock(hashtext('colonia_2027|' || new.sede_preferida || '|' || new.turno_preferido));

  foreach periodo_parcial in array public.colonia_2027_periodos_solapados(new.periodo)
  loop
    select count(*)
      into cantidad
      from public.inscripciones_colonia_2027 existente
     where existente.id is distinct from new.id
       and existente.sede_preferida = new.sede_preferida
       and existente.turno_preferido = new.turno_preferido
       and existente.estado <> 'baja'
       and public.colonia_2027_periodos_solapados(existente.periodo) @> array[periodo_parcial]::text[];

    if cantidad >= 10 then
      raise exception using
        errcode = 'P0001',
        message = 'CAPACITY_FULL',
        detail = periodo_parcial;
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists validar_cupo_colonia_2027_trigger
  on public.inscripciones_colonia_2027;

create trigger validar_cupo_colonia_2027_trigger
before insert or update of sede_preferida, turno_preferido, periodo, estado
on public.inscripciones_colonia_2027
for each row
execute function public.validar_cupo_colonia_2027();

revoke all on function public.colonia_2027_periodos_solapados(text) from public, anon, authenticated;
revoke all on function public.validar_cupo_colonia_2027() from public, anon, authenticated;
