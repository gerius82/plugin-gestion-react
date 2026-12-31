-- Conservar alumnos, contactos, pagos e historial; cerrar solo los ciclos terminados.
update public.matriculas
set estado = 'finalizada', fecha_fin = '2026-02-28'
where ciclo_codigo = 'TDV' and estado = 'activa';

update public.matriculas
set estado = 'finalizada', fecha_fin = '2026-12-19'
where ciclo_codigo = 'CICLO_2026' and estado = 'activa';

update public.ciclos
set activo = false
where codigo in ('TDV', 'CICLO_2026');

-- Ocultar la Colonia y cerrar también los envíos desde un enlace directo.
update public.inscripciones_colonia_2027_config
set visible = false, updated_at = now()
where id = 'global';
