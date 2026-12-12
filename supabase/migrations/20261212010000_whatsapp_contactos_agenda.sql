create table if not exists public.whatsapp_contactos_agenda (
  id uuid primary key default gen_random_uuid(),
  nombre text not null default '',
  telefono text not null,
  telefono_normalizado text not null unique,
  origen text not null default 'google_contacts',
  etiquetas text not null default '',
  importado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);

create index if not exists whatsapp_contactos_agenda_nombre_idx
  on public.whatsapp_contactos_agenda (nombre);

alter table public.whatsapp_contactos_agenda enable row level security;

comment on table public.whatsapp_contactos_agenda is
  'Agenda privada importada para identificar teléfonos conocidos en el centro de WhatsApp.';
