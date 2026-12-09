alter table public.inscripciones_colonia_2027
  drop constraint if exists inscripciones_colonia_2027_periodo_check;

alter table public.inscripciones_colonia_2027
  add constraint inscripciones_colonia_2027_periodo_check
  check (periodo in (
    'enero',
    'enero_primera_quincena',
    'enero_segunda_quincena',
    'febrero',
    'febrero_primera_quincena',
    'febrero_segunda_quincena',
    'ambos'
  ));
