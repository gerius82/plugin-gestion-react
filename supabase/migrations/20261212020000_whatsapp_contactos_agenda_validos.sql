delete from public.whatsapp_contactos_agenda
where telefono_normalizado !~ '^\d{10}$';

alter table public.whatsapp_contactos_agenda
  add constraint whatsapp_contactos_agenda_telefono_normalizado_valido
  check (telefono_normalizado ~ '^\d{10}$');
