-- Robótica Inclusiva es un taller distinto del Taller de Verano 2027.
insert into public.ciclos (
  codigo, nombre_publico, fecha_inicio, fecha_inicio_ciclo, fecha_fin,
  activo, descripcion, orden
)
select
  'RI_2027', 'Robótica Inclusiva 2027', date '2026-12-29',
  date '2027-01-11', date '2027-02-28', true,
  'Taller de robótica y programación inclusiva (TEA) para adolescentes de 14 a 18 años, en Fisherton.',
  3
where not exists (select 1 from public.ciclos where codigo = 'RI_2027');

update public.cursos
set ciclo = 'RI_2027'
where ciclo = 'TDV_2027' and nombre = 'Robótica Inclusiva';

update public.turnos
set ciclo_codigo = 'RI_2027'
where ciclo_codigo = 'TDV_2027' and sede = 'Fisherton'
  and hora = '10:00 a 12:00' and dia in ('Lunes', 'Miércoles');

update public.turnos_profes
set ciclo_codigo = 'RI_2027'
where ciclo_codigo = 'TDV_2027' and sede = 'Fisherton'
  and hora = '10:00 a 12:00' and dia in ('Lunes', 'Miércoles');

-- Mantener el control de cupo sobre el ciclo separado.
create or replace function public.validar_cupo_robotica_inclusiva()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  cantidad integer;
begin
  if new.ciclo_codigo <> 'RI_2027' or new.sede <> 'Fisherton'
     or new.hora <> '10:00 a 12:00' or new.dia not in ('Lunes', 'Miércoles')
     or new.estado <> 'activa' or coalesce(new.lista_espera, false)
     or not exists (
       select 1 from public.cursos
       where id = new.curso_id and ciclo = 'RI_2027' and nombre = 'Robótica Inclusiva'
     ) then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('robotica_inclusiva_2027|' || new.dia));
  select count(*) into cantidad
  from public.matriculas
  where ciclo_codigo = 'RI_2027' and curso_id = new.curso_id
    and sede = new.sede and dia = new.dia and hora = new.hora
    and estado = 'activa' and not coalesce(lista_espera, false)
    and id is distinct from new.id;
  if cantidad >= 7 then
    raise exception 'El turno de Robótica Inclusiva del % está completo', new.dia
      using errcode = '23514';
  end if;
  return new;
end;
$$;

update public.matriculas
set ciclo_codigo = 'RI_2027'
where ciclo_codigo = 'TDV_2027'
  and curso_id in (
    select id from public.cursos
    where ciclo = 'RI_2027' and nombre = 'Robótica Inclusiva'
  );

update public.inscripciones
set tipo_inscripcion = 'RI_2027'
where tipo_inscripcion = 'TDV_2027' and curso = 'Robótica Inclusiva';
