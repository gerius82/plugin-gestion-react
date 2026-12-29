-- Robótica Inclusiva comparte el ciclo de verano, pero tiene curso y horarios propios.
insert into public.cursos (
  nombre, ciclo, descripcion, edad_min, edad_max, activo,
  turnos_config, cupos_config, precio_curso, precio_inscripcion
)
select
  'Robótica Inclusiva', 'TDV_2027',
  'Taller de robótica inclusiva de enero y febrero de 2027, en Fisherton. Se puede asistir lunes, miércoles o ambos días.',
  14, 18, true,
  '{"Fisherton":{"Lunes":["10:00 a 12:00"],"Miércoles":["10:00 a 12:00"]}}'::jsonb,
  '{"Fisherton":{"Lunes":{"10:00 a 12:00":7},"Miércoles":{"10:00 a 12:00":7}}}'::jsonb,
  null, null
where not exists (
  select 1 from public.cursos where ciclo = 'TDV_2027' and nombre = 'Robótica Inclusiva'
);

insert into public.turnos (ciclo_codigo, sede, dia, hora, cupo_maximo, activo)
values
  ('TDV_2027', 'Fisherton', 'Lunes', '10:00 a 12:00', 7, true),
  ('TDV_2027', 'Fisherton', 'Miércoles', '10:00 a 12:00', 7, true)
on conflict (ciclo_codigo, sede, dia, hora) do update
set cupo_maximo = excluded.cupo_maximo, activo = excluded.activo;

-- La comprobación en la base evita superar siete plazas si llegan envíos simultáneos.
create or replace function public.validar_cupo_robotica_inclusiva()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  cantidad integer;
begin
  if new.ciclo_codigo <> 'TDV_2027' or new.sede <> 'Fisherton'
     or new.hora <> '10:00 a 12:00' or new.dia not in ('Lunes', 'Miércoles')
     or new.estado <> 'activa' or coalesce(new.lista_espera, false)
     or not exists (
       select 1 from public.cursos
       where id = new.curso_id and ciclo = 'TDV_2027' and nombre = 'Robótica Inclusiva'
     ) then
    return new;
  end if;

  perform pg_advisory_xact_lock(hashtext('robotica_inclusiva_2027|' || new.dia));
  select count(*) into cantidad
  from public.matriculas
  where ciclo_codigo = 'TDV_2027' and curso_id = new.curso_id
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

drop trigger if exists validar_cupo_robotica_inclusiva_trigger on public.matriculas;
create trigger validar_cupo_robotica_inclusiva_trigger
before insert or update on public.matriculas
for each row execute function public.validar_cupo_robotica_inclusiva();
