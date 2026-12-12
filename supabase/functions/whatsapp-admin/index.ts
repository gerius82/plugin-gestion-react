const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "apikey, authorization, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const jsonResponse = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" },
  });

const requiredSecret = (name: string) => {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error(`Falta configurar ${name}`);
  return value;
};

const supabaseUrl = () => requiredSecret("SUPABASE_URL");
const serviceRoleKey = () => requiredSecret("SUPABASE_SERVICE_ROLE_KEY");

const serviceHeaders = (extra: Record<string, string> = {}) => ({
  apikey: serviceRoleKey(),
  Authorization: `Bearer ${serviceRoleKey()}`,
  ...extra,
});

const normalizePhone = (value: unknown) => {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.slice(-10);
};

const normalizeOutboundPhone = (value: unknown) => {
  const digits = String(value || "").replace(/\D/g, "");
  if (/^549\d{10}$/.test(digits)) return digits;
  if (/^54\d{10}$/.test(digits)) return `549${digits.slice(2)}`;
  if (/^\d{10}$/.test(digits)) return `549${digits}`;
  return "";
};

const summerTemplateName = "inscripcion_verano_2027";
const summerTemplateLanguage = "es_AR";
const summerTemplateText = `☀️🤖 *¡Ya está abierta la inscripción al Taller de Robótica de Verano 2027!*

¡Este verano, la diversión también está en Plugin! En un ambiente climatizado, los chicos y chicas de *5 a 12 años* van a construir y programar robots, compartir con otros y descubrir la tecnología a través del juego. No necesitan conocimientos previos.

🏠 Las clases son bajo techo, así que, aunque el verano venga lluvioso, los chicos pueden seguir disfrutando de sus actividades.

💰 *Cuota mensual:* $65.000
🎟️ *Inscripción sin cargo*

📍 *Fisherton · Eva Perón 8128*
• Martes y jueves de 18:30 a 20:00
• Sábados de 09:30 a 11:00

📍 *Calle Mendoza · Mendoza 3024*
• Martes, miércoles y jueves de 18:30 a 20:00
• Sábados de 09:30 a 11:00 o de 11:30 a 13:00

👉 Tocá el botón *Inscribirme* para elegir sede y turno.

Si tienen alguna duda, escríbannos por acá. ¡Los esperamos! 🤖`;

const parseBody = async (request: Request) => {
  try {
    return await request.json();
  } catch {
    return {};
  }
};

const verifyAdmin = async (request: Request) => {
  const authorization = request.headers.get("authorization") || "";
  if (!authorization.toLowerCase().startsWith("bearer ")) return false;

  const response = await fetch(`${supabaseUrl()}/auth/v1/user`, {
    headers: {
      apikey: requiredSecret("SUPABASE_ANON_KEY"),
      Authorization: authorization,
    },
  });
  if (!response.ok) return false;
  const user = await response.json();
  return String(user?.email || "").trim().toLowerCase() === "plugin.robotica@gmail.com";
};

const rest = async (path: string, init: RequestInit = {}) => {
  const response = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
    ...init,
    headers: serviceHeaders({
      ...(init.headers as Record<string, string> || {}),
    }),
  });
  if (!response.ok) throw new Error(await response.text());
  if (response.status === 204) return null;
  const text = await response.text();
  return text ? JSON.parse(text) : null;
};

const fetchPaged = async (path: string, maxRows = 10000) => {
  const rows: Array<Record<string, any>> = [];
  const pageSize = 1000;
  const separator = path.includes("?") ? "&" : "?";
  for (let offset = 0; offset < maxRows; offset += pageSize) {
    const page = await rest(`${path}${separator}limit=${pageSize}&offset=${offset}`);
    rows.push(...(page || []));
    if (!page || page.length < pageSize) break;
  }
  return rows;
};

const fetchContacts = async (phones: string[]) => {
  const normalized = [...new Set(phones.map(normalizePhone).filter(Boolean))];
  if (!normalized.length) return [];
  const phoneList = `(${normalized.join(",")})`;
  const filter = encodeURIComponent(
    `(telefono_busqueda.in.${phoneList},telefono_alternativo_busqueda.in.${phoneList})`,
  );
  return await rest(
    `inscripciones?select=id,persona_id,nombre,apellido,responsable,telefono,telefono_busqueda,telefono_alternativo,telefono_alternativo_busqueda&or=${filter}`,
  );
};

const fetchAllContacts = async () =>
  await fetchPaged(
    "inscripciones?select=id,persona_id,nombre,apellido,responsable,telefono,telefono_busqueda,telefono_alternativo,telefono_alternativo_busqueda,activo,creado_en&order=responsable.asc.nullslast,nombre.asc",
  );

const fetchAllActiveEnrollments = async () =>
  await fetchPaged(
    "matriculas?select=id,alumno_id,estado,curso_nombre,sede,dia,hora,ciclo_codigo&estado=eq.activa",
  );

const fetchAllAddressBookContacts = async () =>
  await fetchPaged("whatsapp_contactos_agenda?select=nombre,telefono,telefono_normalizado");

const proposalTemplateModule = "whatsapp_propuestas";

const fetchRecentWhatsAppMessages = async () => {
  const since = new Date();
  since.setFullYear(since.getFullYear() - 1);
  const rows: Array<Record<string, any>> = [];
  const pageSize = 1000;
  for (let offset = 0; offset < 10000; offset += pageSize) {
    const page = await rest(
      `whatsapp_messages?select=id,from_phone,contact_name,message_type,text_body,payload,received_at&received_at=gte.${encodeURIComponent(since.toISOString())}&order=received_at.desc&limit=${pageSize}&offset=${offset}`,
    );
    rows.push(...(page || []));
    if (!page || page.length < pageSize) break;
  }
  return rows;
};

const buildUnregisteredContacts = async () => {
  const [messages, contacts, addressBook, templates] = await Promise.all([
    fetchRecentWhatsAppMessages(),
    fetchAllContacts(),
    fetchAllAddressBookContacts(),
    rest(`avisos_plantillas?select=id,label,text,orden,activo,modulo&modulo=eq.${proposalTemplateModule}&activo=eq.true&order=orden.asc`),
  ]);
  const knownPhones = new Set<string>();
  for (const contact of contacts || []) {
    for (const phone of [
      contact.telefono_busqueda || contact.telefono,
      contact.telefono_alternativo_busqueda || contact.telefono_alternativo,
    ]) {
      const normalized = normalizePhone(phone);
      if (normalized) knownPhones.add(normalized);
    }
  }
  for (const contact of addressBook || []) {
    const normalized = normalizePhone(contact.telefono_normalizado || contact.telefono);
    if (normalized) knownPhones.add(normalized);
  }

  const grouped = new Map<string, Record<string, any>>();
  for (const message of messages || []) {
    if (message.payload?._direction === "outbound") continue;
    const phone = normalizePhone(message.from_phone);
    if (!phone || knownPhones.has(phone)) continue;
    const current = grouped.get(phone);
    if (!current) {
      grouped.set(phone, {
        phone: normalizeOutboundPhone(message.from_phone) || String(message.from_phone || "").replace(/\D/g, ""),
        contactName: String(message.contact_name || "").trim(),
        lastMessageAt: message.received_at,
        lastMessageText: String(message.text_body || "").trim(),
        lastMessageType: message.message_type || "text",
        inboundCount: 1,
      });
    } else {
      current.inboundCount += 1;
      if (!current.contactName && message.contact_name) current.contactName = String(message.contact_name).trim();
    }
  }

  return {
    contacts: [...grouped.values()].sort((left, right) =>
      new Date(right.lastMessageAt).getTime() - new Date(left.lastMessageAt).getTime()
    ),
    templates: templates || [],
  };
};

const importAddressBookContacts = async (items: Array<Record<string, any>>) => {
  const unique = new Map<string, Record<string, string>>();
  for (const item of items || []) {
    const normalized = normalizePhone(item.phone || item.telefono);
    if (normalized.length !== 10) continue;
    const rawPhone = String(item.phone || item.telefono || "").trim();
    const name = String(item.name || item.nombre || "").trim().replace(/\s+/g, " ").slice(0, 200);
    const labels = String(item.labels || item.etiquetas || "").trim().slice(0, 500);
    const current = unique.get(normalized);
    if (!current || (!current.nombre && name)) {
      unique.set(normalized, {
        nombre: name,
        telefono: rawPhone || normalized,
        telefono_normalizado: normalized,
        origen: "google_contacts",
        etiquetas: labels,
        actualizado_en: new Date().toISOString(),
      });
    }
  }
  const rows = [...unique.values()];
  for (let offset = 0; offset < rows.length; offset += 500) {
    await rest("whatsapp_contactos_agenda?on_conflict=telefono_normalizado", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify(rows.slice(offset, offset + 500)),
    });
  }
  return { imported: rows.length };
};

const fetchCampaignAudience = async (audience: string) => {
  if (!["active", "inactive", "all"].includes(audience)) throw new Error("Filtro de destinatarios inválido.");
  const [contacts, enrollments] = await Promise.all([
    fetchAllContacts(),
    rest("matriculas?select=id,alumno_id,estado&limit=10000"),
  ]);

  const groups = new Map<string, {
    ids: Set<string>;
    names: Set<string>;
    phone: string;
    hasActive: boolean;
  }>();
  const idToGroup = new Map<string, string>();

  for (const contact of contacts || []) {
    const groupId = String(contact.persona_id || contact.id || "");
    if (!groupId) continue;
    if (!groups.has(groupId)) {
      groups.set(groupId, {
        ids: new Set<string>(),
        names: new Set<string>(),
        phone: "",
        hasActive: false,
      });
    }
    const group = groups.get(groupId)!;
    for (const id of [contact.id, contact.persona_id].filter(Boolean)) {
      group.ids.add(String(id));
      idToGroup.set(String(id), groupId);
    }
    const name = `${String(contact.nombre || "").trim()} ${String(contact.apellido || "").trim()}`.trim();
    if (name) group.names.add(name);
    if (!group.phone && contact.telefono) group.phone = String(contact.telefono);
  }

  for (const enrollment of enrollments || []) {
    const groupId = idToGroup.get(String(enrollment.alumno_id || ""));
    const group = groupId ? groups.get(groupId) : null;
    if (!group) continue;
    const state = String(enrollment.estado || "").toLowerCase();
    if (state === "activa") group.hasActive = true;
  }

  const eligibleGroups = [...groups.values()].filter((group) => {
    if (audience === "active") return group.hasActive;
    if (audience === "inactive") return !group.hasActive;
    return true;
  });
  const recipientsByPhone = new Map<string, { phone: string; displayName: string; studentIds: string[]; names: Set<string>; ids: Set<string> }>();
  let invalidPhones = 0;

  for (const group of eligibleGroups) {
    const phone = normalizeOutboundPhone(group.phone);
    if (!phone) {
      invalidPhones += 1;
      continue;
    }
    if (!recipientsByPhone.has(phone)) {
      recipientsByPhone.set(phone, { phone, displayName: "", studentIds: [], names: new Set(), ids: new Set() });
    }
    const recipient = recipientsByPhone.get(phone)!;
    for (const name of group.names) recipient.names.add(name);
    for (const id of group.ids) recipient.ids.add(id);
  }

  const recipients = [...recipientsByPhone.values()]
    .map((recipient) => ({
      phone: recipient.phone,
      displayName: [...recipient.names].sort((a, b) => a.localeCompare(b, "es")).join(" / ") || recipient.phone,
      studentIds: [...recipient.ids],
      studentCount: recipient.names.size || 1,
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName, "es"));

  return {
    audience,
    students: eligibleGroups.length,
    withValidPhone: eligibleGroups.length - invalidPhones,
    invalidPhones,
    uniqueRecipients: recipients.length,
    sharedPhones: recipients.filter((recipient) => recipient.studentCount > 1).length,
    recipients,
  };
};

const uploadTemplateImage = async (image: Record<string, any>) => {
  const mimeType = String(image?.type || "").toLowerCase();
  const fileName = String(image?.name || "verano-robotica-2027.png")
    .replace(/[^a-zA-Z0-9._-]/g, "-")
    .slice(0, 100);
  const base64 = String(image?.base64 || "").replace(/\s/g, "");
  if (!["image/jpeg", "image/png"].includes(mimeType) || !base64) {
    throw new Error("Seleccioná una imagen PNG o JPG.");
  }
  let imageBytes: Uint8Array;
  try {
    const decoded = atob(base64);
    imageBytes = Uint8Array.from(decoded, (character) => character.charCodeAt(0));
  } catch {
    throw new Error("No se pudo leer la imagen seleccionada.");
  }
  if (!imageBytes.length || imageBytes.length > 5 * 1024 * 1024) {
    throw new Error("La imagen debe pesar menos de 5 MB.");
  }

  const uploadForm = new FormData();
  uploadForm.append("messaging_product", "whatsapp");
  uploadForm.append("type", mimeType);
  uploadForm.append("file", new Blob([imageBytes], { type: mimeType }), fileName);
  const uploadResponse = await fetch(
    `https://graph.facebook.com/v24.0/${encodeURIComponent(requiredSecret("WHATSAPP_PHONE_NUMBER_ID"))}/media`,
    {
      method: "POST",
      headers: { Authorization: `Bearer ${requiredSecret("WHATSAPP_ACCESS_TOKEN")}` },
      body: uploadForm,
    },
  );
  const uploadResult = await uploadResponse.json().catch(() => ({}));
  if (!uploadResponse.ok || !uploadResult?.id) {
    throw new Error(
      uploadResult?.error?.error_data?.details
        || uploadResult?.error?.message
        || "Meta no pudo cargar la imagen de la plantilla.",
    );
  }
  return { mediaId: String(uploadResult.id), fileName, mimeType };
};

const fetchEnrollments = async (contacts: Array<Record<string, any>>) => {
  const ids = [...new Set(contacts.flatMap((item) => [item.persona_id, item.id]).filter(Boolean))];
  if (!ids.length) return [];
  const filter = encodeURIComponent(`(${ids.join(",")})`);
  return await rest(
    `matriculas?select=id,alumno_id,estado,curso_nombre,sede,dia,hora,ciclo_codigo&alumno_id=in.${filter}&estado=eq.activa`,
  );
};

const buildInbox = async () => {
  const [conversations, messages, settings, contacts, enrollments] = await Promise.all([
    rest("whatsapp_conversations?select=*&order=last_message_at.desc.nullslast&limit=200"),
    rest("whatsapp_messages?select=id,wa_message_id,from_phone,contact_name,message_type,text_body,media_id,payload,received_at,status&order=received_at.desc&limit=500"),
    rest("whatsapp_bot_settings?select=*&id=eq.true&limit=1"),
    fetchAllContacts(),
    fetchAllActiveEnrollments(),
  ]);
  return {
    conversations: conversations || [],
    messages: messages || [],
    contacts: contacts || [],
    enrollments: enrollments || [],
    settings: settings?.[0] || { simulation_only: true, sending_enabled: false },
  };
};

const buildMessageUpdates = async () => {
  const [conversations, messages] = await Promise.all([
    rest("whatsapp_conversations?select=*&order=last_message_at.desc.nullslast&limit=200"),
    rest("whatsapp_messages?select=id,wa_message_id,from_phone,contact_name,message_type,text_body,media_id,payload,received_at,status&order=received_at.desc&limit=500"),
  ]);
  return {
    conversations: conversations || [],
    messages: messages || [],
  };
};

const uniqueContacts = (contacts: Array<Record<string, any>>) => {
  const seen = new Set<string>();
  return contacts.filter((contact) => {
    const name = `${contact?.nombre || ""} ${contact?.apellido || ""}`
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/\s+/g, " ");
    const key = name
      ? `name:${name}`
      : `person:${contact?.persona_id || contact?.id || "unknown"}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

const findContext = async (phone: string) => {
  const contactRecords = await fetchContacts([phone]);
  const enrollments = await fetchEnrollments(contactRecords || []);
  return { contacts: uniqueContacts(contactRecords || []), enrollments: enrollments || [] };
};

const studentLabel = (contact: Record<string, any>) =>
  `${contact?.nombre || ""} ${contact?.apellido || ""}`.trim() || "el alumno";

const normalizeBotInput = (value: unknown) =>
  String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const includesAny = (value: string, terms: string[]) =>
  terms.some((term) => value === term || value.includes(term));

const botOptionDefinitions = [
  { action: "courses", label: "Talleres e inscripciones" },
  { action: "recovery", label: "Recuperar una clase", requiresActiveEnrollment: true },
  { action: "schedule_change", label: "Cambio de turno", requiresActiveEnrollment: true },
  { action: "schedule", label: "Horarios de clase", requiresActiveEnrollment: true },
  { action: "locations", label: "Sedes y direcciones" },
  { action: "promos", label: "Promos" },
  { action: "birthday", label: "Festejá tu cumple" },
  { action: "human", label: "Hablar con una persona" },
];

const buildBotOptions = (hasActiveEnrollment: boolean) =>
  botOptionDefinitions
    .filter((option) => hasActiveEnrollment || !option.requiresActiveEnrollment)
    .map((option, index) => ({ ...option, id: String(index + 1) }));

const publicSiteUrl = () =>
  (Deno.env.get("PUBLIC_SITE_URL")?.trim() || "https://gestion.plugin.ar").replace(/\/$/, "");

const courseEnrollmentUrl = (course: Record<string, any>) =>
  `${publicSiteUrl()}/formulario?origen=padres&from=menu-inscripcion-cursos&ciclo=${encodeURIComponent(course.ciclo)}&curso_id=${encodeURIComponent(course.id)}`;

const numberedOptions = (items: Array<Record<string, any>>) =>
  items.map((item, index) => ({ ...item, id: String(index + 1) }));

const fetchActiveCycles = async () =>
  await rest("ciclos?select=codigo,nombre_publico,descripcion,fecha_inicio,fecha_fin,orden&activo=eq.true&order=orden.asc");

const fetchCycleCourses = async (cycleCode: string) =>
  await rest(
    `cursos?select=id,nombre,descripcion,ciclo,turnos_config,precio_curso,precio_inscripcion,edad_min,edad_max&ciclo=eq.${encodeURIComponent(cycleCode)}&activo=eq.true&order=nombre.asc`,
  );

const fetchCourse = async (courseId: string) => {
  const rows = await rest(
    `cursos?select=id,nombre,descripcion,ciclo,turnos_config,precio_curso,precio_inscripcion,edad_min,edad_max&id=eq.${encodeURIComponent(courseId)}&activo=eq.true&limit=1`,
  );
  return rows?.[0] || null;
};

const formatCurrency = (value: unknown) => {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "A consultar";
  if (amount === 0) return "Sin cargo";
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(amount);
};

const parseScheduleConfig = (value: unknown) => {
  if (!value) return {};
  if (typeof value === "object") return value as Record<string, any>;
  try {
    const parsed = JSON.parse(String(value));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
};

const scheduleStart = (value: unknown) => {
  const match = String(value || "").match(/(\d{1,2}:\d{2})/);
  return match ? match[1].padStart(5, "0") : String(value || "").trim();
};

const normalizeSchedulePart = (value: unknown) =>
  normalizeBotInput(value).replace(/\s+/g, " ");

const courseScheduleKeys = (course: Record<string, any>) => {
  const keys = new Set<string>();
  const config = parseScheduleConfig(course.turnos_config);
  for (const [location, days] of Object.entries(config)) {
    if (!days || typeof days !== "object") continue;
    for (const [day, rawTimes] of Object.entries(days as Record<string, any>)) {
      const times = Array.isArray(rawTimes)
        ? rawTimes
        : rawTimes && typeof rawTimes === "object"
          ? Object.values(rawTimes).flat()
          : [rawTimes];
      for (const time of times.filter(Boolean)) {
        keys.add(`${normalizeSchedulePart(location)}|${normalizeSchedulePart(day)}|${scheduleStart(time)}`);
      }
    }
  }
  return keys;
};

const fetchAvailableSchedules = async (course: Record<string, any>) => {
  const configuredKeys = courseScheduleKeys(course);
  if (!configuredKeys.size) return [];
  const [schedules, enrollments] = await Promise.all([
    rest(
      `turnos?select=sede,dia,hora,cupo_maximo&ciclo_codigo=eq.${encodeURIComponent(course.ciclo)}&activo=eq.true&order=sede.asc,dia.asc,hora.asc`,
    ),
    rest(
      `matriculas?select=sede,dia,hora&ciclo_codigo=eq.${encodeURIComponent(course.ciclo)}&estado=eq.activa&limit=5000`,
    ),
  ]);
  const counts = new Map<string, number>();
  for (const enrollment of enrollments || []) {
    const key = `${normalizeSchedulePart(enrollment.sede)}|${normalizeSchedulePart(enrollment.dia)}|${scheduleStart(enrollment.hora)}`;
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const dayOrder = ["lunes", "martes", "miercoles", "jueves", "viernes", "sabado", "domingo"];
  return (schedules || [])
    .map((schedule: Record<string, any>) => {
      const key = `${normalizeSchedulePart(schedule.sede)}|${normalizeSchedulePart(schedule.dia)}|${scheduleStart(schedule.hora)}`;
      const enrolled = counts.get(key) || 0;
      const capacity = schedule.cupo_maximo == null ? null : Number(schedule.cupo_maximo);
      return { ...schedule, key, enrolled, capacity, available: capacity == null || enrolled < capacity };
    })
    .filter((schedule: Record<string, any>) => configuredKeys.has(schedule.key))
    .sort((left: Record<string, any>, right: Record<string, any>) => {
      const locationComparison = String(left.sede || "").localeCompare(String(right.sede || ""), "es");
      if (locationComparison !== 0) return locationComparison;
      const leftDay = dayOrder.indexOf(normalizeSchedulePart(left.dia));
      const rightDay = dayOrder.indexOf(normalizeSchedulePart(right.dia));
      const dayComparison = (leftDay === -1 ? 99 : leftDay) - (rightDay === -1 ? 99 : rightDay);
      if (dayComparison !== 0) return dayComparison;
      return scheduleStart(left.hora).localeCompare(scheduleStart(right.hora));
    });
};

const argentinaDateIso = (date: Date) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return `${value("year")}-${value("month")}-${value("day")}`;
};

const argentinaTimeMinutes = (date = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Argentina/Buenos_Aires",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value || 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value || 0);
  return hour * 60 + minute;
};

const scheduleMinutes = (value: unknown) => {
  const [hour, minute] = scheduleStart(value).split(":").map(Number);
  return Number.isFinite(hour) && Number.isFinite(minute) ? hour * 60 + minute : null;
};

const recoveryCalendar = () => {
  const dates: Array<Record<string, string>> = [];
  const dayNames = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
  const now = new Date();
  for (let offset = 0; offset < 14; offset += 1) {
    const date = new Date(now.getTime() + offset * 24 * 60 * 60 * 1000);
    const iso = argentinaDateIso(date);
    const midday = new Date(`${iso}T12:00:00-03:00`);
    const day = dayNames[midday.getDay()];
    if (day === "Domingo") continue;
    dates.push({
      iso,
      day,
      label: new Intl.DateTimeFormat("es-AR", {
        timeZone: "America/Argentina/Buenos_Aires",
        weekday: "long",
        day: "2-digit",
        month: "2-digit",
      }).format(midday),
    });
  }
  return dates;
};

const recoveryUrl = (phone: string) =>
  `${publicSiteUrl()}/recuperar?from=whatsapp&telefono=${encodeURIComponent(normalizePhone(phone))}`;

const scheduleChangeUrl = (phone: string) =>
  `${publicSiteUrl()}/cambio-turno?from=whatsapp&telefono=${encodeURIComponent(normalizePhone(phone))}`;

const recoveryOptionDateLabel = (value: unknown) => {
  const iso = String(value || "").split("T")[0];
  const date = new Date(`${iso}T12:00:00-03:00`);
  if (!iso || Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-AR", {
    day: "numeric",
    month: "long",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(date);
};

const fetchRecoveryOptions = async (context: Record<string, any>) => {
  const enrollments = Array.isArray(context.enrollments) ? context.enrollments : [];
  if (!enrollments.length) return [];
  const studentIds = [...new Set(enrollments.map((item: Record<string, any>) => String(item.alumno_id || "")).filter(Boolean))];
  const [recentByStudent, holidays] = await Promise.all([
    Promise.all(studentIds.map((studentId) => rest(
      `asistencias?select=fecha,tipo,recuperada&alumno_id=eq.${encodeURIComponent(studentId)}&tipo=in.(regular,ausente)&order=fecha.desc&limit=6`,
    ))),
    rest("feriados?select=fecha"),
  ]);
  const optionLabels: string[] = [];
  const included = new Set<string>();
  for (const attendance of recentByStudent.flat()) {
    if (attendance.tipo !== "ausente" || attendance.recuperada !== false) continue;
    const label = recoveryOptionDateLabel(attendance.fecha);
    if (label && !included.has(label)) {
      optionLabels.push(label);
      included.add(label);
    }
  }

  const holidaySet = new Set(
    (holidays || []).map((item: Record<string, any>) => String(item.fecha || "").split("T")[0]).filter(Boolean),
  );
  const regularDay = normalizeSchedulePart(enrollments[0]?.dia);
  const todayIso = argentinaDateIso(new Date());
  for (let offset = 0; regularDay && offset < 60; offset += 1) {
    const date = new Date(`${todayIso}T12:00:00-03:00`);
    date.setUTCDate(date.getUTCDate() + offset);
    const iso = argentinaDateIso(date);
    const weekday = normalizeSchedulePart(new Intl.DateTimeFormat("es-AR", {
      weekday: "long",
      timeZone: "America/Argentina/Buenos_Aires",
    }).format(date));
    if (weekday !== regularDay || holidaySet.has(iso)) continue;
    const label = recoveryOptionDateLabel(iso);
    if (!included.has(label)) optionLabels.push(`${label} (próxima clase)`);
    break;
  }
  return optionLabels;
};

const fetchRecoveryAvailability = async (context: Record<string, any>) => {
  const enrollments = Array.isArray(context.enrollments) ? context.enrollments : [];
  if (!enrollments.length) return [];

  const calendar = recoveryCalendar();
  if (!calendar.length) return [];
  const start = calendar[0].iso;
  const end = calendar[calendar.length - 1].iso;
  const today = argentinaDateIso(new Date());
  const currentMinutes = argentinaTimeMinutes();
  const holidays = await rest(`feriados?select=fecha&fecha=gte.${start}&fecha=lte.${end}`);
  const holidaySet = new Set(
    (holidays || []).map((item: Record<string, any>) => String(item.fecha || "").split("T")[0]).filter(Boolean),
  );
  const usableDates = calendar.filter((item) => !holidaySet.has(item.iso));

  const groups = new Map<string, Array<Record<string, any>>>();
  for (const enrollment of enrollments) {
    const key = `${String(enrollment.ciclo_codigo || "")}|${normalizeSchedulePart(enrollment.sede)}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(enrollment);
  }

  const results: Array<Record<string, any>> = [];
  for (const groupEnrollments of groups.values()) {
    const sample = groupEnrollments[0];
    const cycle = String(sample.ciclo_codigo || "");
    const location = String(sample.sede || "");
    if (!cycle || !location) continue;
    const [schedules, regularEnrollments, recoveries] = await Promise.all([
      rest(
        `turnos?select=sede,dia,hora,cupo_maximo&ciclo_codigo=eq.${encodeURIComponent(cycle)}&sede=eq.${encodeURIComponent(location)}&activo=eq.true&order=dia.asc,hora.asc`,
      ),
      rest(
        `matriculas?select=sede,dia,hora&ciclo_codigo=eq.${encodeURIComponent(cycle)}&sede=eq.${encodeURIComponent(location)}&estado=eq.activa&limit=5000`,
      ),
      rest(
        `asistencias?select=fecha,turno,sede&tipo=eq.recuperacion&fecha=gte.${start}&fecha=lte.${end}&sede=eq.${encodeURIComponent(location)}&limit=5000`,
      ),
    ]);

    const regularCounts = new Map<string, number>();
    for (const item of regularEnrollments || []) {
      const key = `${normalizeSchedulePart(item.dia)}|${scheduleStart(item.hora)}`;
      regularCounts.set(key, (regularCounts.get(key) || 0) + 1);
    }
    const recoveryCounts = new Map<string, number>();
    for (const item of recoveries || []) {
      const date = String(item.fecha || "").split("T")[0];
      const key = `${date}|${normalizeSchedulePart(item.turno)}`;
      recoveryCounts.set(key, (recoveryCounts.get(key) || 0) + 1);
    }

    for (const enrollment of groupEnrollments) {
      const contact = (context.contacts || []).find((item: Record<string, any>) =>
        [item.id, item.persona_id].filter(Boolean).map(String).includes(String(enrollment.alumno_id))
      );
      const options: Array<Record<string, any>> = [];
      for (const date of usableDates) {
        for (const schedule of schedules || []) {
          if (normalizeSchedulePart(schedule.dia) !== normalizeSchedulePart(date.day)) continue;
          const startsAt = scheduleMinutes(schedule.hora);
          if (date.iso === today && startsAt !== null && startsAt <= currentMinutes) continue;
          const isUsualSchedule = groupEnrollments.some((current: Record<string, any>) =>
            String(current.alumno_id) === String(enrollment.alumno_id)
            && normalizeSchedulePart(current.dia) === normalizeSchedulePart(schedule.dia)
            && scheduleStart(current.hora) === scheduleStart(schedule.hora)
          );
          if (isUsualSchedule) continue;
          const scheduleKey = `${normalizeSchedulePart(schedule.dia)}|${scheduleStart(schedule.hora)}`;
          const recoveryKey = `${date.iso}|${normalizeSchedulePart(`${schedule.dia} ${schedule.hora}`)}`;
          const occupied = (regularCounts.get(scheduleKey) || 0) + (recoveryCounts.get(recoveryKey) || 0);
          const parsedCapacity = Number(schedule.cupo_maximo);
          const capacity = schedule.cupo_maximo == null || !Number.isFinite(parsedCapacity) ? null : parsedCapacity;
          const availablePlaces = capacity == null ? null : Math.max(0, capacity - occupied);
          if (availablePlaces === 0) continue;
          options.push({
            date: date.iso,
            dateLabel: `${date.label.slice(0, 1).toUpperCase()}${date.label.slice(1)}`,
            day: schedule.dia,
            time: scheduleStart(schedule.hora),
            location,
            availablePlaces,
          });
        }
      }
      results.push({
        studentId: enrollment.alumno_id,
        student: studentLabel(contact || {}),
        course: enrollment.curso_nombre || "",
        options: options.slice(0, 12),
      });
    }
  }

  const unique = new Map<string, Record<string, any>>();
  for (const result of results) {
    const key = `${result.studentId}|${result.course}`;
    if (!unique.has(key)) unique.set(key, result);
  }
  return [...unique.values()];
};

const currentMonthName = () => {
  const value = new Intl.DateTimeFormat("es-AR", {
    month: "long",
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());
  return `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`;
};

const currentArgentinaDate = () => new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  timeZone: "America/Argentina/Buenos_Aires",
}).format(new Date());

const paymentProposal = async (phone: string, detectedAmount: number) => {
  const contacts = await fetchContacts([phone]);
  const studentIds = [...new Set(
    (contacts || []).flatMap((contact: Record<string, any>) => [contact.persona_id, contact.id]).filter(Boolean).map(String),
  )];
  if (!studentIds.length) return { students: [], candidates: [], alreadyRegistered: [], month: currentMonthName() };
  const idFilter = encodeURIComponent(`(${studentIds.join(",")})`);
  const year = new Date().getFullYear();
  const [allEnrollments, payments, initialPromos] = await Promise.all([
    rest(`matriculas?select=id,alumno_id,curso_id,ciclo_codigo,curso_nombre,creado_en&alumno_id=in.${idFilter}&estado=eq.activa&limit=200`),
    rest(`pagos?select=id,alumno_id,mes,pago_mes,pago_inscripcion,monto_total,creado_en&alumno_id=in.${idFilter}&creado_en=gte.${year}-01-01T00:00:00Z&creado_en=lt.${year + 1}-01-01T00:00:00Z&limit=1000`),
    rest(`promos_grupo?select=grupo_id,alumno_id,descuento_pct&alumno_id=in.${idFilter}&limit=200`),
  ]);
  const cycleCodes = [...new Set(
    (allEnrollments || []).map((item: Record<string, any>) => String(item.ciclo_codigo || "").trim()).filter(Boolean),
  )];
  const cycles = cycleCodes.length
    ? await rest(
      `ciclos?select=codigo,fecha_inicio,fecha_inicio_ciclo,fecha_fin&codigo=in.${encodeURIComponent(`(${cycleCodes.join(",")})`)}&limit=200`,
    )
    : [];
  const cyclesByCode = new Map((cycles || []).map((cycle: Record<string, any>) => [String(cycle.codigo), cycle]));
  const today = currentArgentinaDate();
  const enrollments = (allEnrollments || []).filter((enrollment: Record<string, any>) => {
    const cycleCode = String(enrollment.ciclo_codigo || "").trim();
    const cycle = cyclesByCode.get(cycleCode);
    if (!cycle) return true;
    const startsOn = String(cycle.fecha_inicio_ciclo || cycle.fecha_inicio || "").slice(0, 10);
    const endsOn = String(cycle.fecha_fin || "").slice(0, 10);
    return (!startsOn || startsOn <= today) && (!endsOn || endsOn >= today);
  });
  const courseIds = [...new Set((enrollments || []).map((item: Record<string, any>) => item.curso_id).filter(Boolean).map(String))];
  const courses = courseIds.length
    ? await rest(`cursos?select=id,nombre,precio_curso,precio_inscripcion&id=in.${encodeURIComponent(`(${courseIds.join(",")})`)}&limit=200`)
    : [];
  const coursesById = new Map((courses || []).map((course: Record<string, any>) => [String(course.id), course]));
  const promosByStudent = new Map(
    (initialPromos || []).map((promo: Record<string, any>) => [String(promo.alumno_id), Number(promo.descuento_pct || 10)]),
  );
  const contactsById = new Map<string, Record<string, any>>();
  for (const contact of contacts || []) {
    for (const id of [contact.persona_id, contact.id].filter(Boolean)) contactsById.set(String(id), contact);
  }
  const month = currentMonthName();
  const obligations: Array<Record<string, any>> = [];
  const students = studentIds.map((studentId) => {
    const studentEnrollments = (enrollments || []).filter((item: Record<string, any>) => String(item.alumno_id) === studentId);
    const contact = contactsById.get(studentId) || {};
    const name = `${contact.nombre || ""} ${contact.apellido || ""}`.trim() || `Alumno ${studentId}`;
    const promoPct = promosByStudent.has(studentId)
      ? Math.max(0, Math.min(100, Number(promosByStudent.get(studentId))))
      : studentEnrollments.length >= 2 ? 10 : 0;
    const factor = 1 - promoPct / 100;
    const studentPayments = (payments || []).filter((payment: Record<string, any>) => String(payment.alumno_id) === studentId);
    const tuitionPaid = studentPayments.some((payment: Record<string, any>) => payment.pago_mes && payment.mes === month);
    const registrationPaid = studentPayments.some((payment: Record<string, any>) => payment.pago_inscripcion);
    const tuitionBase = studentEnrollments.reduce((sum: number, enrollment: Record<string, any>) => {
      const course = coursesById.get(String(enrollment.curso_id));
      return sum + Number(course?.precio_curso || 0);
    }, 0);
    const registrationBase = studentEnrollments.reduce((highest: number, enrollment: Record<string, any>) => {
      const course = coursesById.get(String(enrollment.curso_id));
      return Math.max(highest, Number(course?.precio_inscripcion || 0));
    }, 0);
    const discountDetail = promoPct
      ? promosByStudent.has(studentId) ? `Promo grupo ${promoPct}%` : `Promo doble turno ${promoPct}%`
      : null;
    if (!tuitionPaid && tuitionBase > 0) {
      obligations.push({ studentId, name, kind: "tuition", amount: Math.round(tuitionBase * factor), promoPct, discountDetail });
    }
    if (!registrationPaid && registrationBase > 0) {
      obligations.push({ studentId, name, kind: "registration", amount: Math.round(registrationBase * factor), promoPct, discountDetail });
    }
    return { id: studentId, name, promoPct, activeEnrollments: studentEnrollments.length };
  });

  const registeredItems = (payments || []).filter((payment: Record<string, any>) => {
    const relevant = (payment.pago_mes && payment.mes === month) || payment.pago_inscripcion;
    return relevant && Number(payment.monto_total || 0) > 0;
  }).slice(0, 14);
  const alreadyRegistered: Array<Record<string, any>> = [];
  for (let mask = 1; mask < (1 << registeredItems.length); mask += 1) {
    const selected = registeredItems.filter((_item: Record<string, any>, index: number) => (mask & (1 << index)) !== 0);
    const total = selected.reduce((sum: number, item: Record<string, any>) => sum + Number(item.monto_total || 0), 0);
    const difference = Math.abs(total - detectedAmount);
    if (difference > Math.max(1, Math.round(detectedAmount * 0.005))) continue;
    const detail = selected.map((payment: Record<string, any>) => {
      const contact = contactsById.get(String(payment.alumno_id)) || {};
      const name = `${contact.nombre || ""} ${contact.apellido || ""}`.trim() || `Alumno ${payment.alumno_id}`;
      const concepts = [
        payment.pago_mes ? `cuota de ${payment.mes || month}` : "",
        payment.pago_inscripcion ? "inscripción" : "",
      ].filter(Boolean).join(" e ");
      return `${name}: ${concepts}`;
    }).join(" · ");
    alreadyRegistered.push({ total, difference, detail, paymentIds: selected.map((item: Record<string, any>) => item.id) });
  }
  alreadyRegistered.sort((left, right) => left.difference - right.difference || left.paymentIds.length - right.paymentIds.length);

  const matches: Array<Record<string, any>> = [];
  const tolerance = Math.max(1, Math.round(detectedAmount * 0.005));
  const searchable = obligations.slice(0, 14);
  for (let mask = 1; mask < (1 << searchable.length); mask += 1) {
    const selected = searchable.filter((_item, index) => (mask & (1 << index)) !== 0);
    const total = selected.reduce((sum, item) => sum + item.amount, 0);
    const difference = Math.abs(total - detectedAmount);
    if (difference > tolerance) continue;
    const grouped = new Map<string, Record<string, any>>();
    for (const item of selected) {
      const allocation = grouped.get(item.studentId) || {
        studentId: item.studentId,
        name: item.name,
        tuition: false,
        registration: false,
        amount: 0,
        promoPct: item.promoPct || null,
        discountDetail: item.discountDetail,
      };
      allocation[item.kind] = true;
      allocation.amount += item.amount;
      grouped.set(item.studentId, allocation);
    }
    const allocations = [...grouped.values()];
    const detail = allocations.map((item) => {
      const concepts = [item.tuition ? `cuota de ${month}` : "", item.registration ? "inscripción" : ""].filter(Boolean).join(" e ");
      return `${item.name}: ${concepts}`;
    }).join(" · ");
    matches.push({ id: `candidate-${matches.length + 1}`, total, difference, detail, allocations });
  }
  matches.sort((left, right) => left.difference - right.difference || left.allocations.length - right.allocations.length);
  return {
    students: uniqueContacts(contacts || []).map((contact) => ({ id: contact.persona_id || contact.id, name: studentLabel(contact) })),
    candidates: matches.slice(0, 5),
    alreadyRegistered: alreadyRegistered.slice(0, 3),
    month,
  };
};

const courseDetailResponse = (course: Record<string, any>, context: Record<string, any>) => {
  const ageText = course.edad_min != null || course.edad_max != null
    ? `${course.edad_min ?? "?"} a ${course.edad_max ?? "?"} años`
    : "A consultar";
  const description = String(course.descripcion || "Consultanos para conocer los contenidos y la modalidad del taller.").trim();
  return {
    message: `*${course.nombre}*\n\n${description}\n\n👦 Edades: ${ageText}\n📝 Inscripción: ${formatCurrency(course.precio_inscripcion)}\n💳 Cuota: ${formatCurrency(course.precio_curso)}`,
    options: numberedOptions([
      { action: `schedules:${course.id}`, label: "Ver horarios disponibles" },
      { url: courseEnrollmentUrl(course), label: "Quiero inscribirme" },
      { action: `cycle:${course.ciclo}`, label: "Volver a talleres" },
      { action: "menu", label: "Volver al menú principal" },
    ]),
    nextStep: "course_detail",
    context,
  };
};

const simulate = async (phone: string, input: string) => {
  const rawInput = String(input || "").trim();
  const normalizedInput = normalizeBotInput(input);
  const context = await findContext(phone);
  const hasActiveEnrollment = context.enrollments.length > 0;
  const options = buildBotOptions(hasActiveEnrollment);
  const selectedAction = options.find((option) => option.id === normalizedInput)?.action
    || botOptionDefinitions.find((option) => option.action === rawInput)?.action;
  const greeting = includesAny(normalizedInput, ["hola", "buen dia", "buenas tardes", "buenas noches", "menu", "inicio"]);

  if (rawInput.startsWith("cycle:")) {
    const cycleCode = rawInput.slice("cycle:".length);
    const [cycles, courses] = await Promise.all([fetchActiveCycles(), fetchCycleCourses(cycleCode)]);
    const cycle = (cycles || []).find((item: Record<string, any>) => String(item.codigo) === cycleCode);
    if (!courses?.length) {
      return {
        message: "Todavía no hay talleres publicados para esta propuesta.",
        options: numberedOptions([
          { action: "courses", label: "Ver otras propuestas" },
          { action: "menu", label: "Volver al menú principal" },
        ]),
        nextStep: "catalog",
        context,
      };
    }
    if (courses.length === 1) return courseDetailResponse(courses[0], context);
    return {
      message: `Estos son los talleres disponibles en *${cycle?.nombre_publico || cycleCode}*. Elegí uno para ver la información:`,
      options: numberedOptions([
        ...courses.map((course: Record<string, any>) => ({ action: `course:${course.id}`, label: course.nombre })),
        { action: "courses", label: "Volver a propuestas" },
        { action: "menu", label: "Volver al menú principal" },
      ]),
      nextStep: "courses",
      context,
    };
  }

  if (rawInput.startsWith("course:")) {
    const course = await fetchCourse(rawInput.slice("course:".length));
    if (!course) {
      return {
        message: "Ese taller ya no se encuentra disponible.",
        options,
        nextStep: "menu",
        context,
      };
    }
    return courseDetailResponse(course, context);
  }

  if (rawInput.startsWith("schedules:")) {
    const course = await fetchCourse(rawInput.slice("schedules:".length));
    if (!course) {
      return { message: "Ese taller ya no se encuentra disponible.", options, nextStep: "menu", context };
    }
    const schedules = await fetchAvailableSchedules(course);
    const locations = [...new Set(
      schedules
        .map((schedule: Record<string, any>) => String(schedule.sede || "").trim())
        .filter(Boolean),
    )];
    return {
      message: locations.length
        ? `¿Para qué sede querés consultar los horarios de *${course.nombre}*?`
        : `Todavía no hay horarios publicados para *${course.nombre}*.`,
      options: numberedOptions([
        ...locations.map((location) => ({
          action: `location-schedules:${course.id}:${encodeURIComponent(location)}`,
          label: location,
        })),
        { action: `course:${course.id}`, label: "Volver a la información" },
        { action: "menu", label: "Volver al menú principal" },
      ]),
      nextStep: "schedule_locations",
      context,
    };
  }

  if (rawInput.startsWith("location-schedules:")) {
    const selection = rawInput.slice("location-schedules:".length);
    const separator = selection.indexOf(":");
    const courseId = separator >= 0 ? selection.slice(0, separator) : "";
    let selectedLocation = "";
    try {
      selectedLocation = separator >= 0 ? decodeURIComponent(selection.slice(separator + 1)) : "";
    } catch {
      selectedLocation = "";
    }
    const course = await fetchCourse(courseId);
    if (!course || !selectedLocation) {
      return { message: "No pudimos encontrar esa sede.", options, nextStep: "menu", context };
    }
    const schedules = (await fetchAvailableSchedules(course)).filter((schedule: Record<string, any>) =>
      normalizeSchedulePart(schedule.sede) === normalizeSchedulePart(selectedLocation)
    );
    const lines = schedules.map((schedule: Record<string, any>) =>
      `• ${schedule.dia} ${schedule.hora}${schedule.available ? "" : " (lista de espera)"}`
    );
    return {
      message: lines.length
        ? `Horarios de *${course.nombre}* en *${selectedLocation}*:\n\n${lines.join("\n")}\n\nLos cupos pueden cambiar mientras completás la inscripción.`
        : `Todavía no hay horarios publicados para *${course.nombre}* en *${selectedLocation}*.`,
      options: numberedOptions([
        { url: courseEnrollmentUrl(course), label: "Quiero inscribirme" },
        { action: `schedules:${course.id}`, label: "Elegir otra sede" },
        { action: `course:${course.id}`, label: "Volver a la información" },
        { action: "menu", label: "Volver al menú principal" },
      ]),
      nextStep: "schedules",
      context,
    };
  }

  if (rawInput.startsWith("enroll:")) {
    const course = await fetchCourse(rawInput.slice("enroll:".length));
    if (!course) {
      return { message: "Ese taller ya no se encuentra disponible.", options, nextStep: "menu", context };
    }
    const enrollmentUrl = courseEnrollmentUrl(course);
    return {
      message: `Podés comenzar la inscripción a *${course.nombre}* desde:\n${enrollmentUrl}`,
      options: numberedOptions([
        { action: `course:${course.id}`, label: "Volver a la información" },
        { action: "menu", label: "Volver al menú principal" },
      ]),
      nextStep: "enrollment",
      context,
    };
  }

  if (selectedAction === "schedule" || includesAny(normalizedInput, ["horario", "cuando tiene", "cuando es", "proxima clase", "dia de clase"])) {
    if (!hasActiveEnrollment) {
      return {
        message: "Para consultar un horario de cursado, elegí *Talleres e inscripciones* o *Hablar con una persona*.",
        options,
        nextStep: "menu",
        context,
      };
    }

    const lines = context.enrollments.map((enrollment: Record<string, any>) => {
      const contact = context.contacts.find((item: Record<string, any>) =>
        [item.id, item.persona_id].filter(Boolean).map(String).includes(String(enrollment.alumno_id))
      );
      const schedule = [enrollment.dia, enrollment.hora ? `${enrollment.hora} hs` : "", enrollment.sede]
        .filter(Boolean)
        .join(" · ");
      return `• ${studentLabel(contact)}${enrollment.curso_nombre ? ` — ${enrollment.curso_nombre}` : ""}: ${schedule || "horario a confirmar"}`;
    });
    return {
      message: `Estos son los horarios activos asociados a este teléfono:\n\n${lines.join("\n")}\n\n¿Necesitás consultar algo más?`,
      options,
      nextStep: "menu",
      context,
    };
  }

  if (selectedAction === "recovery" || includesAny(normalizedInput, ["recuper", "falto", "falta", "ausencia", "cambiar clase"])) {
    if (!hasActiveEnrollment) {
      return {
        message: "La recuperación corresponde a alumnos con cursado activo. Podés elegir *Talleres e inscripciones* o *Hablar con una persona*.",
        options,
        nextStep: "menu",
        context,
      };
    }
    const recoveryOptions = await fetchRecoveryOptions(context);
    const recoveryLines = recoveryOptions.length
      ? recoveryOptions.map((option: string) => `• ${option}`).join("\n")
      : "No hay fechas para recuperar";
    return {
      message: `*Recordamos:*\n\n- ✅ Las ausencias justificadas podrán recuperarse en otros turnos según disponibilidad.\n- 🚫 Los feriados NO podrán recuperarse.\n\n*Clases para recuperar:*\n${recoveryLines}`,
      options: numberedOptions([
        { url: recoveryUrl(phone), label: "Gestionar recupero" },
        { action: "menu", label: "Volver al menú principal" },
      ]),
      nextStep: "recovery",
      context,
    };
  }

  if (selectedAction === "schedule_change" || includesAny(normalizedInput, ["cambio de turno", "cambiar turno", "cambiar horario", "otro turno"])) {
    if (argentinaDateIso(new Date()) > "2026-12-19") {
      return {
        message: "El ciclo 2026 finalizó el 19 de diciembre. Los cambios de turno ya están cerrados.",
        options: numberedOptions([
          { action: "menu", label: "Volver al menú principal" },
          { action: "human", label: "Hablar con una persona" },
        ]),
        nextStep: "menu",
        context,
      };
    }
    if (!hasActiveEnrollment) {
      return {
        message: "El cambio de turno corresponde a alumnos con cursado activo. Podés elegir *Talleres e inscripciones* o *Hablar con una persona*.",
        options,
        nextStep: "menu",
        context,
      };
    }
    return {
      message: "Abrí la pantalla de cambio de turno para consultar los horarios disponibles.",
      options: numberedOptions([
        { url: scheduleChangeUrl(phone), label: "Gestionar cambio de turno" },
        { action: "menu", label: "Volver al menú principal" },
      ]),
      nextStep: "schedule_change",
      context,
    };
  }

  if (selectedAction === "courses" || includesAny(normalizedInput, ["curso", "taller", "inscripcion", "inscribir", "vacante"])) {
    const cycles = await fetchActiveCycles();
    return {
      message: cycles?.length
        ? "Elegí una propuesta para conocer sus talleres:"
        : "Todavía no hay propuestas de talleres publicadas.",
      options: numberedOptions([
        ...(cycles || []).map((cycle: Record<string, any>) => ({
          action: `cycle:${cycle.codigo}`,
          label: cycle.nombre_publico || cycle.codigo,
        })),
        { action: "menu", label: "Volver al menú principal" },
      ]),
      nextStep: "cycles",
      context,
    };
  }

  if (selectedAction === "locations" || includesAny(normalizedInput, ["sede", "direccion", "donde queda", "ubicacion"])) {
    return {
      message: "Nuestras sedes son:\n\n📍 *Fisherton*\nEva Perón 8128, Rosario\n\n📍 *Calle Mendoza*\nMendoza 3024, Rosario",
      options: numberedOptions([
        { action: "courses", label: "Ver talleres" },
        { action: "menu", label: "Volver al menú principal" },
      ]),
      nextStep: "locations",
      context,
    };
  }

  if (selectedAction === "promos" || includesAny(normalizedInput, ["promo", "promocion", "descuento", "beneficio"])) {
    return {
      message: `*Promos vigentes* 🎉

👧 *Promo Hermanos — 10% de descuento*
10% de descuento en la cuota mensual para hermanos.

🤝 *Promo Mejores Amigos — 10% de descuento*
10% de descuento en la cuota mensual para mejores amigos que vengan juntos.

☀️ *Taller de Verano 2027 — Inscripción bonificada*
Quienes realicen el Taller de Verano 2027 no abonan inscripción al Ciclo 2027.

📅 *Promo doble turno — 10% de descuento*
Si el alumno asiste dos veces por semana, en el mismo o en distintos talleres, tiene 10% de descuento en la cuota.`,
      options: numberedOptions([
        { action: "courses", label: "Ver talleres e inscripciones" },
        { action: "human", label: "Consultar con una persona" },
        { action: "menu", label: "Volver al menú principal" },
      ]),
      nextStep: "promos",
      context,
    };
  }

  if (selectedAction === "birthday" || includesAny(normalizedInput, ["cumple", "cumpleanos", "festejo", "festejar"] )) {
    return {
      message: `Conocé nuestras propuestas de cumpleaños creativos para chicos desde:\n${publicSiteUrl()}/cumples-info?from=menu-padres`,
      options,
      nextStep: "menu",
      context,
    };
  }

  if (selectedAction === "human" || includesAny(normalizedInput, ["persona", "humano", "asesor", "atencion", "hablar con alguien"])) {
    return {
      message: "Listo, pausé las respuestas automáticas. Una persona continuará la conversación apenas esté disponible.",
      options: [],
      nextStep: "human",
      context,
    };
  }

  const known = context.contacts.length
    ? `Encontré ${context.contacts.map(studentLabel).join(" y ")} asociado${context.contacts.length > 1 ? "s" : ""} a este teléfono.`
    : "";

  if (!greeting) {
    return {
      message: "No llegué a entender esa consulta. Podés elegir una opción o escribir *persona* para que te atienda alguien.",
      options,
      nextStep: "menu",
      context,
    };
  }

  return {
    message: `¡Hola! Soy el asistente de Plugin Robótica 🤖${known ? `\n\n${known}` : ""}\n\n¿En qué podemos ayudarte?`,
    options,
    nextStep: "menu",
    context,
  };
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const requestUrl = new URL(request.url);
    if (request.method === "POST" && requestUrl.searchParams.get("import_address_book") === "1") {
      const expectedToken = Deno.env.get("CONTACT_IMPORT_TOKEN") || "";
      const providedToken = request.headers.get("x-contact-import-token") || "";
      if (!expectedToken || providedToken !== expectedToken) {
        return jsonResponse(403, { ok: false, error: "Importación no autorizada" });
      }
      const body = await parseBody(request);
      const result = await importAddressBookContacts(Array.isArray(body.contacts) ? body.contacts : []);
      return jsonResponse(200, { ok: true, ...result });
    }
    if (!(await verifyAdmin(request))) {
      return jsonResponse(403, { ok: false, error: "Acceso administrativo requerido" });
    }

    if (request.method === "GET") {
      const mediaId = requestUrl.searchParams.get("media_id")?.trim();
      if (mediaId) {
        if (!/^[A-Za-z0-9._-]+$/.test(mediaId)) {
          return jsonResponse(400, { ok: false, error: "Identificador de imagen inválido" });
        }
        const accessToken = requiredSecret("WHATSAPP_ACCESS_TOKEN");
        const phoneNumberId = requiredSecret("WHATSAPP_PHONE_NUMBER_ID");
        const metadataResponse = await fetch(
          `https://graph.facebook.com/v24.0/${encodeURIComponent(mediaId)}?phone_number_id=${encodeURIComponent(phoneNumberId)}`,
          { headers: { Authorization: `Bearer ${accessToken}` } },
        );
        if (!metadataResponse.ok) {
          console.error("No se pudo consultar la imagen de WhatsApp", await metadataResponse.text());
          return jsonResponse(502, { ok: false, error: "No se pudo obtener la imagen de WhatsApp" });
        }
        const metadata = await metadataResponse.json();
        const mediaResponse = await fetch(metadata.url, {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!mediaResponse.ok) {
          console.error("No se pudo descargar la imagen de WhatsApp", await mediaResponse.text());
          return jsonResponse(502, { ok: false, error: "No se pudo descargar la imagen de WhatsApp" });
        }
        return new Response(await mediaResponse.arrayBuffer(), {
          status: 200,
          headers: {
            ...corsHeaders,
            "Content-Type": metadata.mime_type || mediaResponse.headers.get("content-type") || "application/octet-stream",
            "Cache-Control": "private, max-age=300",
          },
        });
      }
      if (requestUrl.searchParams.get("updates") === "1") {
        return jsonResponse(200, { ok: true, ...(await buildMessageUpdates()) });
      }
      if (requestUrl.searchParams.get("unregistered") === "1") {
        return jsonResponse(200, { ok: true, ...(await buildUnregisteredContacts()) });
      }
      return jsonResponse(200, { ok: true, ...(await buildInbox()) });
    }

    if (request.method !== "POST") {
      return jsonResponse(405, { ok: false, error: "Método no permitido" });
    }

    const body = await parseBody(request);
    if (body.action === "import_address_book") {
      const result = await importAddressBookContacts(Array.isArray(body.contacts) ? body.contacts : []);
      return jsonResponse(200, { ok: true, ...result });
    }
    if (body.action === "save_proposal_template") {
      const label = String(body.label || "").trim().slice(0, 100);
      const text = String(body.text || "").trim().slice(0, 4000);
      if (!label || !text) throw new Error("Completá el nombre y el mensaje de la plantilla.");
      const id = String(body.id || "").trim();
      if (id) {
        const updated = await rest(
          `avisos_plantillas?id=eq.${encodeURIComponent(id)}&modulo=eq.${proposalTemplateModule}`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Prefer: "return=representation" },
            body: JSON.stringify({ label, text }),
          },
        );
        return jsonResponse(200, { ok: true, template: updated?.[0] || null });
      }
      const existing = await rest(
        `avisos_plantillas?select=orden&modulo=eq.${proposalTemplateModule}&order=orden.desc&limit=1`,
      );
      const created = await rest("avisos_plantillas", {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({
          id: `whatsapp-propuesta-${crypto.randomUUID()}`,
          label,
          text,
          modulo: proposalTemplateModule,
          activo: true,
          orden: Number(existing?.[0]?.orden || 0) + 1,
        }),
      });
      return jsonResponse(200, { ok: true, template: created?.[0] || null });
    }

    if (body.action === "delete_proposal_template") {
      const id = String(body.id || "").trim();
      if (!id) throw new Error("Plantilla inválida.");
      await rest(`avisos_plantillas?id=eq.${encodeURIComponent(id)}&modulo=eq.${proposalTemplateModule}`, {
        method: "DELETE",
        headers: { Prefer: "return=minimal" },
      });
      return jsonResponse(200, { ok: true });
    }

    if (body.action === "mark_read") {
      const phone = String(body.phone || "");
      await Promise.all([
        rest(`whatsapp_messages?from_phone=eq.${encodeURIComponent(phone)}&status=eq.unread`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({ status: "read" }),
        }),
        rest(`whatsapp_conversations?phone=eq.${encodeURIComponent(phone)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({ unread_count: 0, updated_at: new Date().toISOString() }),
        }),
      ]);
      return jsonResponse(200, { ok: true });
    }

    if (body.action === "set_bot_mode") {
      const phone = String(body.phone || "");
      const mode = ["active", "paused", "human"].includes(body.mode) ? body.mode : "paused";
      await rest(`whatsapp_conversations?phone=eq.${encodeURIComponent(phone)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ bot_mode: mode, updated_at: new Date().toISOString() }),
      });
      return jsonResponse(200, { ok: true });
    }

    if (body.action === "delete_conversation") {
      const phone = String(body.phone || "").replace(/\D/g, "");
      if (!phone) return jsonResponse(400, { ok: false, error: "Teléfono inválido" });
      await rest(`whatsapp_messages?from_phone=eq.${encodeURIComponent(phone)}`, {
        method: "DELETE",
        headers: { Prefer: "return=minimal" },
      });
      await rest(`whatsapp_conversations?phone=eq.${encodeURIComponent(phone)}`, {
        method: "DELETE",
        headers: { Prefer: "return=minimal" },
      });
      return jsonResponse(200, { ok: true });
    }

    if (body.action === "campaign_audience") {
      const audience = String(body.audience || "active");
      return jsonResponse(200, { ok: true, ...(await fetchCampaignAudience(audience)) });
    }

    if (body.action === "list_campaigns") {
      const campaigns = await rest(
        "whatsapp_campaigns?select=id,name,audience,scheduled_date,window_start,window_end,status,total_recipients,sent_count,failed_count,created_at,started_at,completed_at&order=created_at.desc&limit=20",
      );
      return jsonResponse(200, { ok: true, campaigns: campaigns || [] });
    }

    if (body.action === "cancel_campaign") {
      const campaignId = String(body.campaignId || "");
      if (!campaignId) return jsonResponse(400, { ok: false, error: "Campaña inválida." });
      await rest(`whatsapp_campaigns?id=eq.${encodeURIComponent(campaignId)}&status=in.(queued,running)`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ status: "cancelled", completed_at: new Date().toISOString() }),
      });
      await rest(
        `whatsapp_campaign_recipients?campaign_id=eq.${encodeURIComponent(campaignId)}&status=in.(queued,processing)`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({ status: "cancelled", updated_at: new Date().toISOString() }),
        },
      );
      return jsonResponse(200, { ok: true });
    }

    if (body.action === "create_campaign") {
      const audience = String(body.audience || "active");
      const scheduledDate = String(body.scheduledDate || "");
      const windowStart = String(body.windowStart || "");
      const windowEnd = String(body.windowEnd || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(scheduledDate)) {
        return jsonResponse(400, { ok: false, error: "Elegí una fecha de envío válida." });
      }
      if (!/^\d{2}:\d{2}$/.test(windowStart) || !/^\d{2}:\d{2}$/.test(windowEnd) || windowEnd <= windowStart) {
        return jsonResponse(400, { ok: false, error: "La hora hasta debe ser posterior a la hora desde." });
      }

      const audienceResult = await fetchCampaignAudience(audience);
      const allowedByPhone = new Map(
        audienceResult.recipients.map((recipient: Record<string, any>) => [recipient.phone, recipient]),
      );
      const requestedPhones = [...new Set(
        (Array.isArray(body.phones) ? body.phones : [])
          .map(normalizeOutboundPhone)
          .filter(Boolean),
      )];
      const recipients = requestedPhones
        .map((phone) => allowedByPhone.get(phone))
        .filter(Boolean) as Array<Record<string, any>>;
      if (!recipients.length) {
        return jsonResponse(400, { ok: false, error: "No seleccionaste destinatarios válidos." });
      }
      if (recipients.length !== requestedPhones.length) {
        return jsonResponse(409, { ok: false, error: "La lista cambió. Actualizá los destinatarios antes de enviar." });
      }

      const startAt = new Date(`${scheduledDate}T${windowStart}:00-03:00`).getTime();
      const endAt = new Date(`${scheduledDate}T${windowEnd}:00-03:00`).getTime();
      if (!Number.isFinite(startAt) || !Number.isFinite(endAt) || endAt <= startAt) {
        return jsonResponse(400, { ok: false, error: "La fecha o la franja horaria no son válidas." });
      }
      const now = Date.now();
      if (endAt <= now) {
        return jsonResponse(400, { ok: false, error: "La franja elegida ya terminó. Elegí otra fecha u horario." });
      }
      const effectiveStart = Math.max(startAt, now + 60_000);
      const duration = Math.max(60_000, endAt - effectiveStart);
      const uploaded = await uploadTemplateImage(body.image || {});
      const campaignName = String(body.name || "Taller de Verano 2027").trim().slice(0, 120) || "Taller de Verano 2027";
      const created = await rest("whatsapp_campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({
          name: campaignName,
          template_name: summerTemplateName,
          template_language: summerTemplateLanguage,
          audience,
          image_media_id: uploaded.mediaId,
          image_file_name: uploaded.fileName,
          scheduled_date: scheduledDate,
          window_start: windowStart,
          window_end: windowEnd,
          timezone: "America/Argentina/Buenos_Aires",
          status: "queued",
          total_recipients: recipients.length,
        }),
      });
      const campaign = created?.[0];
      if (!campaign?.id) throw new Error("No se pudo crear la campaña.");

      const recipientRows = recipients.map((recipient, index) => ({
        campaign_id: campaign.id,
        phone: recipient.phone,
        display_name: recipient.displayName,
        student_ids: recipient.studentIds,
        status: "queued",
        scheduled_for: new Date(
          effectiveStart + Math.floor((duration * index) / Math.max(recipients.length, 1)),
        ).toISOString(),
      }));
      for (let index = 0; index < recipientRows.length; index += 250) {
        await rest("whatsapp_campaign_recipients", {
          method: "POST",
          headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify(recipientRows.slice(index, index + 250)),
        });
      }

      fetch(`${supabaseUrl()}/functions/v1/whatsapp-campaign-worker`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: "campaign-created" }),
      }).catch((error) => console.error("No se pudo iniciar el worker", error));

      return jsonResponse(200, {
        ok: true,
        campaign: {
          id: campaign.id,
          name: campaign.name,
          status: campaign.status,
          totalRecipients: recipients.length,
          scheduledDate,
          windowStart,
          windowEnd,
        },
      });
    }

    if (body.action === "send_template_test") {
      const phone = normalizeOutboundPhone(body.phone);
      if (!phone) {
        return jsonResponse(400, {
          ok: false,
          error: "Ingresá un teléfono argentino válido con código de área.",
        });
      }

      const image = body.image || {};
      const mimeType = String(image.type || "").toLowerCase();
      const fileName = String(image.name || "verano-robotica-2027.png")
        .replace(/[^a-zA-Z0-9._-]/g, "-")
        .slice(0, 100);
      const base64 = String(image.base64 || "").replace(/\s/g, "");
      if (!["image/jpeg", "image/png"].includes(mimeType) || !base64) {
        return jsonResponse(400, { ok: false, error: "Seleccioná una imagen PNG o JPG." });
      }

      let imageBytes: Uint8Array;
      try {
        const decoded = atob(base64);
        imageBytes = Uint8Array.from(decoded, (character) => character.charCodeAt(0));
      } catch {
        return jsonResponse(400, { ok: false, error: "No se pudo leer la imagen seleccionada." });
      }
      if (!imageBytes.length || imageBytes.length > 5 * 1024 * 1024) {
        return jsonResponse(400, { ok: false, error: "La imagen debe pesar menos de 5 MB." });
      }

      const accessToken = requiredSecret("WHATSAPP_ACCESS_TOKEN");
      const phoneNumberId = requiredSecret("WHATSAPP_PHONE_NUMBER_ID");
      const uploadForm = new FormData();
      uploadForm.append("messaging_product", "whatsapp");
      uploadForm.append("type", mimeType);
      uploadForm.append("file", new Blob([imageBytes], { type: mimeType }), fileName);
      const uploadResponse = await fetch(
        `https://graph.facebook.com/v24.0/${encodeURIComponent(phoneNumberId)}/media`,
        {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}` },
          body: uploadForm,
        },
      );
      const uploadResult = await uploadResponse.json().catch(() => ({}));
      if (!uploadResponse.ok || !uploadResult?.id) {
        console.error("No se pudo subir la imagen de la plantilla", uploadResult);
        return jsonResponse(502, {
          ok: false,
          error: uploadResult?.error?.error_data?.details
            || uploadResult?.error?.message
            || "Meta no pudo cargar la imagen de la plantilla.",
        });
      }

      const mediaId = String(uploadResult.id);
      const graphResponse = await fetch(
        `https://graph.facebook.com/v24.0/${encodeURIComponent(phoneNumberId)}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: phone,
            type: "template",
            template: {
              name: summerTemplateName,
              language: { code: summerTemplateLanguage },
              components: [
                {
                  type: "header",
                  parameters: [{ type: "image", image: { id: mediaId } }],
                },
              ],
            },
          }),
        },
      );
      const graphResult = await graphResponse.json().catch(() => ({}));
      if (!graphResponse.ok || !graphResult?.messages?.[0]?.id) {
        console.error("No se pudo enviar la plantilla de prueba", graphResult);
        return jsonResponse(502, {
          ok: false,
          error: graphResult?.error?.error_data?.details
            || graphResult?.error?.message
            || "Meta rechazó el envío de la plantilla.",
        });
      }

      const sentAt = new Date().toISOString();
      const messageId = String(graphResult.messages[0].id);
      await rest("whatsapp_messages?on_conflict=wa_message_id", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Prefer: "resolution=ignore-duplicates,return=minimal",
        },
        body: JSON.stringify({
          wa_message_id: messageId,
          from_phone: phone,
          message_type: "template",
          text_body: summerTemplateText,
          media_id: mediaId,
          payload: {
            id: messageId,
            to: phone,
            type: "template",
            template: { name: summerTemplateName, language: summerTemplateLanguage },
            _direction: "outbound",
            _source: "plugin_template_test",
          },
          received_at: sentAt,
          status: "read",
        }),
      });
      await rest("whatsapp_conversations?on_conflict=phone", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        },
        body: JSON.stringify({
          phone,
          unread_count: 0,
          last_message_at: sentAt,
          last_message_preview: "Taller de Robótica de Verano 2027",
          updated_at: sentAt,
        }),
      });
      return jsonResponse(200, { ok: true, messageId, mediaId, phone, sentAt });
    }

    if (body.action === "send_message") {
      const phone = String(body.phone || "").replace(/\D/g, "");
      const text = String(body.text || "").trim();
      if (!phone) return jsonResponse(400, { ok: false, error: "Teléfono inválido" });
      if (!text) return jsonResponse(400, { ok: false, error: "Escribí un mensaje" });
      if (text.length > 4096) return jsonResponse(400, { ok: false, error: "El mensaje es demasiado largo" });

      const recentMessages = await rest(
        `whatsapp_messages?select=received_at,payload&from_phone=eq.${encodeURIComponent(phone)}&order=received_at.desc&limit=100`,
      );
      const lastInbound = (recentMessages || []).find(
        (message: Record<string, any>) => message.payload?._direction !== "outbound",
      );
      const customerWindowOpen = lastInbound?.received_at
        && Date.now() - new Date(lastInbound.received_at).getTime() < 24 * 60 * 60 * 1000;
      if (!customerWindowOpen) {
        return jsonResponse(409, {
          ok: false,
          error: "La ventana de 24 horas está cerrada. Para iniciar la conversación necesitás una plantilla aprobada por Meta.",
        });
      }

      const accessToken = requiredSecret("WHATSAPP_ACCESS_TOKEN");
      const phoneNumberId = requiredSecret("WHATSAPP_PHONE_NUMBER_ID");
      const graphResponse = await fetch(
        `https://graph.facebook.com/v24.0/${encodeURIComponent(phoneNumberId)}/messages`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${accessToken}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            messaging_product: "whatsapp",
            recipient_type: "individual",
            to: phone,
            type: "text",
            text: { preview_url: true, body: text },
          }),
        },
      );
      const graphResult = await graphResponse.json().catch(() => ({}));
      if (!graphResponse.ok || !graphResult?.messages?.[0]?.id) {
        console.error("No se pudo enviar el mensaje de WhatsApp", graphResult);
        return jsonResponse(502, {
          ok: false,
          error: graphResult?.error?.error_data?.details || graphResult?.error?.message || "Meta rechazó el mensaje",
        });
      }

      const sentAt = new Date().toISOString();
      const messageId = String(graphResult.messages[0].id);
      await rest("whatsapp_messages?on_conflict=wa_message_id", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Prefer: "resolution=ignore-duplicates,return=minimal",
        },
        body: JSON.stringify({
          wa_message_id: messageId,
          from_phone: phone,
          message_type: "text",
          text_body: text,
          payload: {
            id: messageId,
            to: phone,
            type: "text",
            text: { body: text },
            _direction: "outbound",
            _source: "plugin_center",
          },
          received_at: sentAt,
          status: "read",
        }),
      });
      await rest(`whatsapp_conversations?phone=eq.${encodeURIComponent(phone)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({
          bot_mode: "human",
          last_message_at: sentAt,
          last_message_preview: text,
          updated_at: sentAt,
        }),
      });
      return jsonResponse(200, { ok: true, messageId, sentAt });
    }

    if (body.action === "analyze_payment_text") {
      const messageId = String(body.messageId || "").trim();
      const amount = Number(body.amount);
      if (!messageId || !Number.isFinite(amount) || amount <= 0) {
        return jsonResponse(400, { ok: false, error: "No se pudo detectar un importe válido." });
      }
      const messages = await rest(
        `whatsapp_messages?id=eq.${encodeURIComponent(messageId)}&select=id,wa_message_id,from_phone,message_type,media_id,payload&limit=1`,
      );
      const message = messages?.[0];
      if (!message || message.payload?._direction === "outbound" || !["image", "document"].includes(message.message_type)) {
        return jsonResponse(404, { ok: false, error: "No se encontró el comprobante recibido." });
      }
      if (message.payload?.payment_analysis?.status === "confirmed") {
        return jsonResponse(409, { ok: false, error: "Este comprobante ya fue confirmado." });
      }
      const proposal = await paymentProposal(message.from_phone, amount);
      const analysis = {
        status: proposal.candidates.length ? "pending_confirmation" : proposal.alreadyRegistered.length ? "already_registered" : "no_match",
        analyzedAt: new Date().toISOString(),
        receipt: {
          amount: Math.round(amount),
          date: String(body.date || "").slice(0, 40) || null,
          operationId: String(body.operationId || "").slice(0, 100) || null,
        },
        month: proposal.month,
        students: proposal.students,
        candidates: proposal.candidates,
        alreadyRegistered: proposal.alreadyRegistered,
      };
      await rest(`whatsapp_messages?id=eq.${encodeURIComponent(messageId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ payload: { ...(message.payload || {}), payment_analysis: analysis } }),
      });
      return jsonResponse(200, { ok: true, analysis });
    }

    if (body.action === "confirm_payment") {
      const messageId = String(body.messageId || "").trim();
      const candidateId = String(body.candidateId || "").trim();
      const messages = await rest(
        `whatsapp_messages?id=eq.${encodeURIComponent(messageId)}&select=id,from_phone,payload&limit=1`,
      );
      const message = messages?.[0];
      const analysis = message?.payload?.payment_analysis;
      if (!message || !analysis) return jsonResponse(404, { ok: false, error: "No se encontró el análisis del comprobante." });
      if (analysis.status === "confirmed") return jsonResponse(409, { ok: false, error: "Este comprobante ya fue confirmado." });
      const candidate = (analysis.candidates || []).find((item: Record<string, any>) => item.id === candidateId);
      if (!candidate) return jsonResponse(400, { ok: false, error: "Elegí una propuesta válida." });
      const year = new Date().getFullYear();
      const createdPayments: Array<Record<string, any>> = [];
      for (const allocation of candidate.allocations || []) {
        const existing = await rest(
          `pagos?select=id,pago_mes,pago_inscripcion,mes,creado_en&alumno_id=eq.${encodeURIComponent(allocation.studentId)}&creado_en=gte.${year}-01-01T00:00:00Z&creado_en=lt.${year + 1}-01-01T00:00:00Z`,
        );
        if (allocation.tuition && (existing || []).some((payment: Record<string, any>) => payment.pago_mes && payment.mes === analysis.month)) {
          return jsonResponse(409, { ok: false, error: `La cuota de ${analysis.month} de ${allocation.name} ya está registrada.` });
        }
        if (allocation.registration && (existing || []).some((payment: Record<string, any>) => payment.pago_inscripcion)) {
          return jsonResponse(409, { ok: false, error: `La inscripción de ${allocation.name} ya está registrada.` });
        }
        createdPayments.push({
          alumno_id: allocation.studentId,
          mes: allocation.tuition ? analysis.month : "N/A",
          pago_mes: !!allocation.tuition,
          pago_inscripcion: !!allocation.registration,
          medio_pago: "transferencia",
          monto_total: Math.round(Number(allocation.amount || 0)),
          descuento_pct: allocation.promoPct || null,
          descuento_detalle: allocation.discountDetail || null,
        });
      }
      if (!createdPayments.length) return jsonResponse(400, { ok: false, error: "La propuesta no contiene pagos." });
      const inserted = await rest("pagos", {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify(createdPayments),
      });
      const confirmedAnalysis = {
        ...analysis,
        status: "confirmed",
        confirmedAt: new Date().toISOString(),
        confirmedCandidateId: candidateId,
        paymentIds: (inserted || []).map((payment: Record<string, any>) => payment.id),
      };
      await rest(`whatsapp_messages?id=eq.${encodeURIComponent(messageId)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ payload: { ...(message.payload || {}), payment_analysis: confirmedAnalysis } }),
      });
      return jsonResponse(200, { ok: true, payments: inserted || [], analysis: confirmedAnalysis });
    }

    if (body.action === "simulate") {
      const phone = normalizePhone(body.phone);
      if (!phone) return jsonResponse(400, { ok: false, error: "Ingresá un teléfono" });
      return jsonResponse(200, { ok: true, ...(await simulate(phone, body.input)) });
    }

    return jsonResponse(400, { ok: false, error: "Acción desconocida" });
  } catch (error) {
    console.error(error);
    return jsonResponse(500, {
      ok: false,
      error: error instanceof Error ? error.message : "Error interno",
    });
  }
});
