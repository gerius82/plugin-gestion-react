alter table public.inscripciones_colonia_2027
  drop constraint if exists inscripciones_colonia_2027_periodo_check;

alter table public.inscripciones_colonia_2027
  add constraint inscripciones_colonia_2027_periodo_check
  check (periodo in (
    'enero', 'enero_primera_quincena', 'enero_segunda_quincena',
    'febrero', 'febrero_primera_quincena', 'febrero_segunda_quincena',
    'ambos',
    'enero_primera_quincena_y_febrero',
    'enero_segunda_quincena_y_febrero',
    'enero_y_febrero_primera_quincena',
    'enero_y_febrero_segunda_quincena',
    'enero_primera_y_febrero_primera',
    'enero_primera_y_febrero_segunda',
    'enero_segunda_y_febrero_primera',
    'enero_segunda_y_febrero_segunda'
  ));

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
    when 'enero_primera_quincena_y_febrero' then array['enero_1', 'febrero_1', 'febrero_2']::text[]
    when 'enero_segunda_quincena_y_febrero' then array['enero_2', 'febrero_1', 'febrero_2']::text[]
    when 'enero_y_febrero_primera_quincena' then array['enero_1', 'enero_2', 'febrero_1']::text[]
    when 'enero_y_febrero_segunda_quincena' then array['enero_1', 'enero_2', 'febrero_2']::text[]
    when 'enero_primera_y_febrero_primera' then array['enero_1', 'febrero_1']::text[]
    when 'enero_primera_y_febrero_segunda' then array['enero_1', 'febrero_2']::text[]
    when 'enero_segunda_y_febrero_primera' then array['enero_2', 'febrero_1']::text[]
    when 'enero_segunda_y_febrero_segunda' then array['enero_2', 'febrero_2']::text[]
    else array[]::text[]
  end;
$$;
