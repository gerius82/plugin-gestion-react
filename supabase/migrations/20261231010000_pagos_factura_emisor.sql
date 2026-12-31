-- Identifica inequívocamente el emisor de cada comprobante, sin alterar facturas históricas.
alter table public.pagos
  add column if not exists factura_emisor_cuit bigint,
  add column if not exists factura_punto_venta integer,
  add column if not exists factura_cae text;

comment on column public.pagos.factura_emisor_cuit is
  'CUIT del emisor elegido al solicitar el comprobante.';
comment on column public.pagos.factura_punto_venta is
  'Punto de venta usado para el comprobante.';
comment on column public.pagos.factura_cae is
  'CAE devuelto por ARCA; null si todavía no fue autorizado.';
