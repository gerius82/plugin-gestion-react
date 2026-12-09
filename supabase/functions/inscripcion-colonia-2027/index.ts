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

const allowed = {
  sede_preferida: ["centro", "fisherton"],
  turno_preferido: ["manana", "tarde"],
  periodo: [
    "enero",
    "enero_primera_quincena",
    "enero_segunda_quincena",
    "febrero",
    "febrero_primera_quincena",
    "febrero_segunda_quincena",
    "ambos",
    "enero_primera_quincena_y_febrero",
    "enero_segunda_quincena_y_febrero",
    "enero_y_febrero_primera_quincena",
    "enero_y_febrero_segunda_quincena",
    "enero_primera_y_febrero_primera",
    "enero_primera_y_febrero_segunda",
    "enero_segunda_y_febrero_primera",
    "enero_segunda_y_febrero_segunda",
  ],
  estado: ["pendiente", "contactado", "confirmado", "baja"],
} as const;

const cleanText = (value: unknown, max: number) => String(value || "").trim().slice(0, max);

const parseBody = async (request: Request) => {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 30_000) throw new Error("Solicitud demasiado grande");
  try {
    return await request.json();
  } catch {
    throw new Error("Solicitud inválida");
  }
};

const rest = async (path: string, init: RequestInit = {}) => {
  const response = await fetch(`${supabaseUrl()}/rest/v1/${path}`, {
    ...init,
    headers: serviceHeaders({ ...((init.headers as Record<string, string>) || {}) }),
  });
  const text = await response.text();
  if (!response.ok) {
    const error = new Error(text || `Error ${response.status}`);
    (error as Error & { status?: number }).status = response.status;
    throw error;
  }
  return text ? JSON.parse(text) : null;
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

const hash = async (value: string) => {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest)).map((item) => item.toString(16).padStart(2, "0")).join("");
};

const requireAllowed = (field: keyof typeof allowed, value: unknown) => {
  const normalized = String(value || "");
  if (!(allowed[field] as readonly string[]).includes(normalized)) throw new Error(`Opción inválida en ${field}`);
  return normalized;
};

const ageOnStart = (birthDate: string) => {
  const birth = new Date(`${birthDate}T12:00:00Z`);
  const start = new Date("2027-01-04T12:00:00Z");
  if (Number.isNaN(birth.getTime())) return null;
  let age = start.getUTCFullYear() - birth.getUTCFullYear();
  const beforeBirthday = start.getUTCMonth() < birth.getUTCMonth()
    || (start.getUTCMonth() === birth.getUTCMonth() && start.getUTCDate() < birth.getUTCDate());
  if (beforeBirthday) age -= 1;
  return age;
};

const publicSubmit = async (request: Request) => {
  const body = await parseBody(request);
  if (cleanText(body.website, 100)) return jsonResponse(200, { ok: true });

  const settings = await rest("inscripciones_colonia_2027_config?select=visible&id=eq.global&limit=1");
  if (settings?.[0]?.visible !== true) {
    return jsonResponse(403, { ok: false, error: "Las inscripciones no están disponibles en este momento." });
  }

  const startedAt = Number(body.started_at || 0);
  if (!Number.isFinite(startedAt) || Date.now() - startedAt < 2500) {
    return jsonResponse(429, { ok: false, error: "Esperá unos segundos antes de enviar." });
  }

  const submissionId = String(body.submission_id || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(submissionId)) {
    return jsonResponse(400, { ok: false, error: "Identificador de envío inválido." });
  }

  const nombre = cleanText(body.nombre, 100);
  const apellido = cleanText(body.apellido, 100);
  const fechaNacimiento = cleanText(body.fecha_nacimiento, 10);
  const adulto = cleanText(body.adulto_responsable, 140);
  const telefono = cleanText(body.telefono, 40);
  const email = cleanText(body.email, 160).toLowerCase();
  if (!nombre || !apellido || !adulto) return jsonResponse(400, { ok: false, error: "Completá los datos del alumno y del adulto responsable." });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaNacimiento)) return jsonResponse(400, { ok: false, error: "Ingresá una fecha de nacimiento válida." });
  const age = ageOnStart(fechaNacimiento);
  if (age === null || age < 5 || age > 10) return jsonResponse(400, { ok: false, error: "La colonia está destinada a chicos y chicas de 5 a 10 años." });
  if (!/^[+()\d\s-]{8,40}$/.test(telefono)) return jsonResponse(400, { ok: false, error: "Ingresá un teléfono válido." });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonResponse(400, { ok: false, error: "Ingresá un correo electrónico válido." });
  if (body.acepta_contacto !== true) return jsonResponse(400, { ok: false, error: "Necesitamos autorización para contactarte y confirmar la vacante." });

  const ip = request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
  const userAgent = request.headers.get("user-agent") || "unknown";
  const fingerprint = await hash(`${ip.trim()}|${userAgent.slice(0, 180)}`);
  const since = encodeURIComponent(new Date(Date.now() - 60 * 60 * 1000).toISOString());
  const recent = await rest(`inscripciones_colonia_2027?select=id&abuse_fingerprint=eq.${fingerprint}&created_at=gte.${since}&limit=6`);
  if ((recent || []).length >= 5) return jsonResponse(429, { ok: false, error: "Se alcanzó el límite temporal de envíos. Probá nuevamente más tarde." });

  const row = {
    submission_id: submissionId,
    nombre,
    apellido,
    fecha_nacimiento: fechaNacimiento,
    adulto_responsable: adulto,
    telefono,
    email: email || null,
    sede_preferida: requireAllowed("sede_preferida", body.sede_preferida),
    turno_preferido: requireAllowed("turno_preferido", body.turno_preferido),
    periodo: requireAllowed("periodo", body.periodo),
    observaciones: cleanText(body.observaciones, 1500) || null,
    acepta_contacto: true,
    abuse_fingerprint: fingerprint,
  };

  try {
    await rest("inscripciones_colonia_2027", {
      method: "POST",
      headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
      body: JSON.stringify(row),
    });
  } catch (error) {
    if ((error as Error & { status?: number }).status === 409) return jsonResponse(200, { ok: true, duplicate: true });
    if (error instanceof Error && error.message.includes("CAPACITY_FULL")) {
      return jsonResponse(409, {
        ok: false,
        error: "Ese turno ya alcanzó el cupo máximo de 10 alumnos para el período elegido. Seleccioná otra sede, turno o período.",
      });
    }
    throw error;
  }
  return jsonResponse(201, { ok: true });
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    if (request.method === "GET") {
      const action = new URL(request.url).searchParams.get("action");
      if (action === "status") {
        const settings = await rest("inscripciones_colonia_2027_config?select=visible&id=eq.global&limit=1");
        return jsonResponse(200, { ok: true, visible: settings?.[0]?.visible === true });
      }
      if (!(await verifyAdmin(request))) return jsonResponse(403, { ok: false, error: "Acceso administrativo requerido" });
      const [rows, settings] = await Promise.all([
        rest("inscripciones_colonia_2027?select=id,created_at,updated_at,nombre,apellido,fecha_nacimiento,adulto_responsable,telefono,email,sede_preferida,turno_preferido,periodo,observaciones,estado&order=created_at.desc&limit=2000"),
        rest("inscripciones_colonia_2027_config?select=visible,updated_at&id=eq.global&limit=1"),
      ]);
      return jsonResponse(200, { ok: true, registrations: rows || [], settings: settings?.[0] || { visible: false } });
    }

    if (request.method === "POST") {
      const cloned = request.clone();
      const body = await parseBody(cloned);
      if (body.action === "set_visibility") {
        if (!(await verifyAdmin(request))) return jsonResponse(403, { ok: false, error: "Acceso administrativo requerido" });
        const visible = body.visible === true;
        await rest("inscripciones_colonia_2027_config?id=eq.global", {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({ visible, updated_at: new Date().toISOString() }),
        });
        return jsonResponse(200, { ok: true, visible });
      }
      if (body.action === "update_status") {
        if (!(await verifyAdmin(request))) return jsonResponse(403, { ok: false, error: "Acceso administrativo requerido" });
        const id = String(body.id || "");
        if (!/^[0-9a-f-]{36}$/i.test(id)) return jsonResponse(400, { ok: false, error: "Inscripción inválida." });
        const estado = requireAllowed("estado", body.estado);
        await rest(`inscripciones_colonia_2027?id=eq.${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
          body: JSON.stringify({ estado, updated_at: new Date().toISOString() }),
        });
        return jsonResponse(200, { ok: true, estado });
      }
      return await publicSubmit(request);
    }
    return jsonResponse(405, { ok: false, error: "Método no permitido" });
  } catch (error) {
    console.error(error);
    return jsonResponse(500, { ok: false, error: error instanceof Error ? error.message : "Error interno" });
  }
});
