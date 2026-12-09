import { useEffect, useMemo, useState } from "react";
import { useLocation } from "react-router-dom";
import { FaCheck, FaClock, FaMapMarkerAlt, FaRobot } from "react-icons/fa";
import "@fontsource/nunito-sans/latin-400.css";
import "@fontsource/nunito-sans/latin-600.css";
import "@fontsource/nunito-sans/latin-700.css";
import "@fontsource/nunito-sans/latin-800.css";
import coloniaImage from "../assets/colonia-tecnologica-verano-2027.png";
import { useGestionAuth } from "./GestionAuth";

const DRAFT_KEY = "plugin_colonia_2027_inscripcion_borrador";
const SUBMISSION_KEY = "plugin_colonia_2027_inscripcion_envio";

const initialForm = {
  nombre: "",
  apellido: "",
  fecha_nacimiento: "",
  adulto_responsable: "",
  telefono: "",
  email: "",
  sede_preferida: "",
  turno_preferido: "",
  periodo_enero: "no",
  periodo_febrero: "no",
  observaciones: "",
  acepta_contacto: false,
  website: "",
};

const periodCombinations = {
  "completo|no": "enero",
  "primera|no": "enero_primera_quincena",
  "segunda|no": "enero_segunda_quincena",
  "no|completo": "febrero",
  "no|primera": "febrero_primera_quincena",
  "no|segunda": "febrero_segunda_quincena",
  "completo|completo": "ambos",
  "primera|completo": "enero_primera_quincena_y_febrero",
  "segunda|completo": "enero_segunda_quincena_y_febrero",
  "completo|primera": "enero_y_febrero_primera_quincena",
  "completo|segunda": "enero_y_febrero_segunda_quincena",
  "primera|primera": "enero_primera_y_febrero_primera",
  "primera|segunda": "enero_primera_y_febrero_segunda",
  "segunda|primera": "enero_segunda_y_febrero_primera",
  "segunda|segunda": "enero_segunda_y_febrero_segunda",
};

const selectedPrice = (enero, febrero) => [enero, febrero].reduce((total, value) => {
  if (value === "completo") return total + 250000;
  if (value === "primera" || value === "segunda") return total + 150000;
  return total;
}, 0);

function Choice({ name, value, checked, onChange, title, detail, icon: Icon }) {
  return (
    <label className={`flex cursor-pointer gap-3 rounded-2xl border p-4 transition ${checked ? "border-cyan-500 bg-cyan-50 ring-2 ring-cyan-100" : "border-gray-200 bg-white hover:border-cyan-300"}`}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="mt-1 h-4 w-4 accent-cyan-700" />
      {Icon && <Icon className="mt-0.5 shrink-0 text-xl text-cyan-700" />}
      <span className="min-w-0"><strong className="block whitespace-nowrap text-[15px] font-semibold text-gray-900 xl:text-base">{title}</strong><span className="mt-0.5 block text-sm font-semibold text-gray-500">{detail}</span></span>
    </label>
  );
}

function Field({ label, required = false, children }) {
  return <label className="block text-sm font-semibold text-gray-700">{label}{required && <span className="text-red-500"> *</span>}{children}</label>;
}

export default function FormularioColonia2027() {
  const location = useLocation();
  const { cargando: authLoading, esAdministrador } = useGestionAuth();
  const previewRequested = new URLSearchParams(location.search).get("preview") === "gestion";
  const [config, setConfig] = useState(null);
  const [available, setAvailable] = useState(null);
  const [previewMode, setPreviewMode] = useState(false);
  const [startedAt] = useState(Date.now());
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState(() => {
    try { return { ...initialForm, ...JSON.parse(localStorage.getItem(DRAFT_KEY) || "{}") }; }
    catch { return initialForm; }
  });
  const [submissionId] = useState(() => {
    const stored = localStorage.getItem(SUBMISSION_KEY);
    if (stored) return stored;
    const created = crypto.randomUUID();
    localStorage.setItem(SUBMISSION_KEY, created);
    return created;
  });

  useEffect(() => {
    fetch("/config.json").then((response) => response.json()).then(setConfig).catch(() => setError("No se pudo cargar la configuración."));
  }, []);

  useEffect(() => {
    if (!config || authLoading) return;
    fetch(`${config.supabaseUrl}/functions/v1/inscripcion-colonia-2027?action=status`, { headers: { apikey: config.supabaseKey } })
      .then((response) => response.json())
      .then((result) => {
        const publicVisible = result?.visible === true;
        const adminPreview = !publicVisible && previewRequested && esAdministrador;
        setPreviewMode(adminPreview);
        setAvailable(publicVisible || adminPreview);
      })
      .catch(() => { setAvailable(false); setError("No pudimos comprobar si las inscripciones están disponibles."); });
  }, [authLoading, config, esAdministrador, previewRequested]);

  useEffect(() => { if (!sent) localStorage.setItem(DRAFT_KEY, JSON.stringify(form)); }, [form, sent]);

  const periodo = periodCombinations[`${form.periodo_enero}|${form.periodo_febrero}`] || "";
  const precioElegido = selectedPrice(form.periodo_enero, form.periodo_febrero);
  const completed = useMemo(() => [
    "nombre", "apellido", "fecha_nacimiento", "adulto_responsable", "telefono", "sede_preferida", "turno_preferido",
  ].every((field) => String(form[field] || "").trim()) && Boolean(periodo) && form.acepta_contacto, [form, periodo]);

  const change = (event) => {
    const { name, value, type, checked } = event.target;
    setForm((current) => ({ ...current, [name]: type === "checkbox" ? checked : value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!completed || !config) return setError("Completá todos los campos obligatorios.");
    try {
      setSending(true); setError("");
      const response = await fetch(`${config.supabaseUrl}/functions/v1/inscripcion-colonia-2027`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: config.supabaseKey },
        body: JSON.stringify({ ...form, periodo, submission_id: submissionId, started_at: startedAt }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error(result.error || "No pudimos guardar la inscripción.");
      localStorage.removeItem(DRAFT_KEY); localStorage.removeItem(SUBMISSION_KEY);
      setSent(true); window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (currentError) {
      setError(`${currentError.message} Los datos siguen guardados en este dispositivo.`);
    } finally { setSending(false); }
  };

  if (sent) return (
    <main className="w-full max-w-2xl py-8">
      <div className="rounded-3xl border border-cyan-200 bg-white p-8 text-center shadow-lg sm:p-12">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-green-100 text-2xl text-green-700"><FaCheck /></div>
        <h1 className="mt-5 text-2xl font-black text-gray-900 sm:text-3xl">¡Recibimos la inscripción!</h1>
        <p className="mt-4 text-gray-600">Vamos a contactarte para confirmar disponibilidad, sede y próximos pasos.</p>
        <p className="mt-6 font-bold text-cyan-800">Equipo Plugin Robótica</p>
      </div>
    </main>
  );

  if (available === null) return <main className="w-full max-w-3xl py-10 text-center text-gray-500">Comprobando inscripciones…</main>;
  if (!available) return (
    <main className="w-full max-w-2xl py-8"><div className="rounded-3xl border bg-white p-10 text-center shadow-sm"><FaRobot className="mx-auto text-5xl text-gray-400" /><h1 className="mt-5 text-2xl font-bold">Inscripciones no disponibles</h1><p className="mt-3 text-gray-600">La inscripción a la Colonia Tecnológica 2027 no está habilitada en este momento.</p></div></main>
  );

  const inputClass = "mt-1.5 w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 font-normal text-gray-900 outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100";

  return (
    <main className="w-full max-w-4xl pb-12" style={{ fontFamily: '"Nunito Sans", sans-serif' }}>
      {previewMode && <div className="mb-5 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900"><strong>Vista previa administrativa:</strong> el formulario está oculto para las familias y el envío está deshabilitado.</div>}
      <header className="overflow-hidden rounded-3xl bg-white shadow-xl">
        <img src={coloniaImage} alt="Colonia Tecnológica de Verano 2027" className="max-h-[720px] w-full object-contain" />
        <div className="bg-gradient-to-r from-cyan-800 to-blue-800 p-6 text-white sm:p-8">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-cyan-100">Formulario de inscripción</p>
          <h1 className="mt-2 text-3xl font-black">Colonia Tecnológica de Verano 2027</h1>
          <p className="mt-3 max-w-3xl leading-relaxed text-blue-50">Una propuesta 100% indoor para chicos y chicas de 5 a 10 años, con robótica, ciencia, arte, programación y desafíos grupales.</p>
        </div>
      </header>

      <section className="mt-5 grid gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border bg-white p-4 shadow-sm"><FaClock className="text-cyan-700" /><strong className="mt-2 block">Enero y febrero</strong><span className="text-sm text-gray-500">Podés elegir uno o ambos meses.</span></div>
        <div className="rounded-2xl border bg-white p-4 shadow-sm"><FaMapMarkerAlt className="text-purple-700" /><strong className="mt-2 block">Centro o Fisherton</strong><span className="text-sm text-gray-500">Sede sujeta a confirmación.</span></div>
        <div className="rounded-2xl border bg-white p-4 shadow-sm"><FaRobot className="text-orange-600" /><strong className="mt-2 block">De 5 a 10 años</strong><span className="text-sm text-gray-500">Actividades bajo techo.</span></div>
      </section>

      <section className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-center shadow-sm">
          <span className="text-sm font-bold uppercase tracking-wide text-emerald-800">Mes completo</span>
          <strong className="mt-1 block text-3xl font-black text-emerald-950">$250.000</strong>
        </div>
        <div className="rounded-2xl border border-violet-200 bg-violet-50 p-5 text-center shadow-sm">
          <span className="text-sm font-bold uppercase tracking-wide text-violet-800">Una quincena</span>
          <strong className="mt-1 block text-3xl font-black text-violet-950">$150.000</strong>
        </div>
      </section>

      <form onSubmit={submit} className="mt-5 space-y-5" noValidate>
        <section className="rounded-2xl border bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-xl font-bold">Datos del alumno</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Nombre" required><input name="nombre" value={form.nombre} onChange={change} maxLength="100" className={inputClass} /></Field>
            <Field label="Apellido" required><input name="apellido" value={form.apellido} onChange={change} maxLength="100" className={inputClass} /></Field>
            <Field label="Fecha de nacimiento" required><input name="fecha_nacimiento" type="date" min="2016-01-05" max="2022-01-04" value={form.fecha_nacimiento} onChange={change} className={inputClass} /></Field>
          </div>
        </section>

        <section className="rounded-2xl border bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-xl font-bold">Adulto responsable</h2>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Field label="Nombre y apellido" required><input name="adulto_responsable" value={form.adulto_responsable} onChange={change} maxLength="140" className={inputClass} /></Field>
            <Field label="Teléfono / WhatsApp" required><input name="telefono" type="tel" value={form.telefono} onChange={change} maxLength="40" placeholder="Ej.: 341 555 1234" className={inputClass} /></Field>
            <Field label="Correo electrónico"><input name="email" type="email" value={form.email} onChange={change} maxLength="160" className={inputClass} /></Field>
          </div>
        </section>

        <section className="rounded-2xl border bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-xl font-bold">¿En qué período participaría?</h2>
          <p className="mt-1 text-sm text-gray-500">Elegí una opción para cada mes. Podés combinar una quincena con el mes siguiente completo.</p>
          <h3 className="mt-5 font-bold text-cyan-900">Enero 2027</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Choice name="periodo_enero" value="no" checked={form.periodo_enero === "no"} onChange={change} title="No participa" detail="Enero" />
            <Choice name="periodo_enero" value="primera" checked={form.periodo_enero === "primera"} onChange={change} title="Primera quincena" detail="$150.000" />
            <Choice name="periodo_enero" value="segunda" checked={form.periodo_enero === "segunda"} onChange={change} title="Segunda quincena" detail="$150.000" />
            <Choice name="periodo_enero" value="completo" checked={form.periodo_enero === "completo"} onChange={change} title="Mes completo" detail="$250.000" />
          </div>
          <h3 className="mt-5 font-bold text-cyan-900">Febrero 2027</h3>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Choice name="periodo_febrero" value="no" checked={form.periodo_febrero === "no"} onChange={change} title="No participa" detail="Febrero" />
            <Choice name="periodo_febrero" value="primera" checked={form.periodo_febrero === "primera"} onChange={change} title="Primera quincena" detail="$150.000" />
            <Choice name="periodo_febrero" value="segunda" checked={form.periodo_febrero === "segunda"} onChange={change} title="Segunda quincena" detail="$150.000" />
            <Choice name="periodo_febrero" value="completo" checked={form.periodo_febrero === "completo"} onChange={change} title="Mes completo" detail="$250.000" />
          </div>
          {precioElegido > 0 && <div className="mt-4 rounded-xl bg-emerald-50 p-4 text-center text-emerald-950"><span className="text-sm font-bold uppercase tracking-wide">Total del período elegido</span><strong className="mt-1 block text-2xl">{precioElegido.toLocaleString("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 })}</strong></div>}
          {!periodo && <p className="mt-3 text-sm font-semibold text-red-600">Seleccioná al menos una quincena o un mes completo.</p>}
        </section>

        <section className="rounded-2xl border bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-xl font-bold">Sede preferida</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Choice name="sede_preferida" value="centro" checked={form.sede_preferida === "centro"} onChange={change} title="Rosario Centro" detail="Mendoza 3024" icon={FaMapMarkerAlt} />
            <Choice name="sede_preferida" value="fisherton" checked={form.sede_preferida === "fisherton"} onChange={change} title="Fisherton" detail="Eva Perón 8128" icon={FaMapMarkerAlt} />
          </div>
        </section>

        <section className="rounded-2xl border bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-xl font-bold">Turno preferido</h2>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Choice name="turno_preferido" value="manana" checked={form.turno_preferido === "manana"} onChange={change} title="Turno mañana" detail="8:30 a 12:00" icon={FaClock} />
            <Choice name="turno_preferido" value="tarde" checked={form.turno_preferido === "tarde"} onChange={change} title="Turno tarde" detail="13:30 a 17:00" icon={FaClock} />
          </div>
        </section>

        <section className="rounded-2xl border bg-white p-5 shadow-sm sm:p-6">
          <h2 className="text-xl font-bold">Información adicional</h2>
          <Field label="Observaciones importantes"><textarea name="observaciones" value={form.observaciones} onChange={change} rows="4" maxLength="1500" placeholder="Alergias, necesidades particulares o información que debamos conocer…" className={inputClass} /></Field>
        </section>

        <section className="rounded-2xl border border-blue-200 bg-blue-50 p-5 text-sm leading-relaxed text-blue-950">
          <p><strong>Importante:</strong> completar este formulario registra la solicitud. La vacante, sede y organización definitiva quedan sujetas a disponibilidad y serán confirmadas por Plugin.</p>
          <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl bg-white p-3"><input type="checkbox" name="acepta_contacto" checked={form.acepta_contacto} onChange={change} className="mt-1 h-4 w-4 accent-cyan-700" /><span>Autorizo a Plugin a contactarme por teléfono o WhatsApp para gestionar esta inscripción. *</span></label>
        </section>

        <input name="website" value={form.website} onChange={change} tabIndex="-1" autoComplete="off" className="absolute -left-[9999px]" aria-hidden="true" />
        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>}
        <button type="submit" disabled={sending || !completed || !config || previewMode} className="!w-full rounded-xl !bg-cyan-700 px-6 py-4 text-lg font-bold text-white shadow-lg hover:!bg-cyan-800 disabled:cursor-not-allowed disabled:opacity-50">{previewMode ? "Vista previa — envío deshabilitado" : sending ? "Enviando…" : "Enviar inscripción"}</button>
      </form>
    </main>
  );
}
