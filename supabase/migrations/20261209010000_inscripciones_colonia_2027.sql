create table if not exists public.inscripciones_colonia_2027 (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  submission_id uuid not null unique,
  nombre text not null,
  apellido text not null,
  fecha_nacimiento date not null,
  adulto_responsable text not null,
  telefono text not null,
  email text,
  sede_preferida text not null check (sede_preferida in ('centro', 'fisherton')),
  turno_preferido text not null check (turno_preferido in ('manana', 'tarde')),
  periodo text not null check (periodo in ('enero', 'febrero', 'ambos')),
  observaciones text,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'contactado', 'confirmado', 'baja')),
  acepta_contacto boolean not null default true,
  abuse_fingerprint text not null
);

create index if not exists inscripciones_colonia_2027_created_at_idx
  on public.inscripciones_colonia_2027 (created_at desc);

create index if not exists inscripciones_colonia_2027_estado_idx
  on public.inscripciones_colonia_2027 (estado, created_at desc);

create index if not exists inscripciones_colonia_2027_abuse_idx
  on public.inscripciones_colonia_2027 (abuse_fingerprint, created_at desc);

alter table public.inscripciones_colonia_2027 enable row level security;
revoke all on table public.inscripciones_colonia_2027 from anon, authenticated;
grant all on table public.inscripciones_colonia_2027 to service_role;

create table if not exists public.inscripciones_colonia_2027_config (
  id text primary key,
  visible boolean not null default true,
  updated_at timestamptz not null default now()
);

insert into public.inscripciones_colonia_2027_config (id, visible)
values ('global', true)
on conflict (id) do nothing;

alter table public.inscripciones_colonia_2027_config enable row level security;
revoke all on table public.inscripciones_colonia_2027_config from anon, authenticated;
grant all on table public.inscripciones_colonia_2027_config to service_role;

comment on table public.inscripciones_colonia_2027 is
  'Solicitudes de inscripción a la Colonia Tecnológica de Verano 2027. Acceso mediante Edge Function.';
