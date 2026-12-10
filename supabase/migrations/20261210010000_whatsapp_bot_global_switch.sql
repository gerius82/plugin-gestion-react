alter table public.whatsapp_bot_settings
  add column if not exists enabled boolean not null default false;

update public.whatsapp_bot_settings
set enabled = false,
    updated_at = now()
where id = true;

comment on column public.whatsapp_bot_settings.enabled is
  'Interruptor global de respuestas automáticas de WhatsApp.';
