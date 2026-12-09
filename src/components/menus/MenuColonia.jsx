import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { FaArrowLeft, FaChartBar, FaClipboardList, FaExternalLinkAlt, FaRobot, FaSun, FaUserPlus } from "react-icons/fa";
import { getSupabaseAuthClient } from "../../lib/supabaseAuth";

export default function MenuColonia() {
  const navigate = useNavigate();
  const [config, setConfig] = useState(null);
  const [surveyVisible, setSurveyVisible] = useState(false);
  const [registrationVisible, setRegistrationVisible] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/config.json").then((response) => response.json()).then(setConfig).catch(() => {
      setError("No se pudo cargar la configuración."); setLoading(false);
    });
  }, []);

  useEffect(() => {
    if (!config) return;
    Promise.all([
      fetch(`${config.supabaseUrl}/functions/v1/encuesta-colonia-2027?action=status`, { headers: { apikey: config.supabaseKey } }).then((response) => response.json()),
      fetch(`${config.supabaseUrl}/functions/v1/inscripcion-colonia-2027?action=status`, { headers: { apikey: config.supabaseKey } }).then((response) => response.json()),
    ])
      .then(([survey, registration]) => {
        setSurveyVisible(survey?.visible === true);
        setRegistrationVisible(registration?.visible === true);
      })
      .catch(() => setError("No se pudo consultar el estado de los formularios."))
      .finally(() => setLoading(false));
  }, [config]);

  const changeVisibility = async (type) => {
    try {
      setSaving(type); setError("");
      const client = await getSupabaseAuthClient();
      const { data } = await client.auth.getSession();
      const isRegistration = type === "registration";
      const next = isRegistration ? !registrationVisible : !surveyVisible;
      const endpoint = isRegistration ? "inscripcion-colonia-2027" : "encuesta-colonia-2027";
      const response = await fetch(`${config.supabaseUrl}/functions/v1/${endpoint}`, {
        method: "POST",
        headers: { apikey: config.supabaseKey, Authorization: `Bearer ${data.session?.access_token || ""}`, "Content-Type": "application/json" },
        body: JSON.stringify({ action: "set_visibility", visible: next }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error(result.error || "No se pudo cambiar la visibilidad.");
      if (isRegistration) setRegistrationVisible(next); else setSurveyVisible(next);
    } catch (currentError) { setError(currentError.message); }
    finally { setSaving(""); }
  };

  const VisibilityPanel = ({ type, visible, title, description }) => (
    <section className="flex flex-col gap-4 rounded-2xl border bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between">
      <div><div className="flex items-center gap-2"><span className={`h-2.5 w-2.5 rounded-full ${visible ? "bg-green-500" : "bg-gray-400"}`} /><h2 className="font-bold text-gray-900">{title}</h2></div><p className="mt-1 text-sm text-gray-600">{loading ? "Consultando estado…" : visible ? description : "Oculto para las familias y cerrado para nuevos envíos."}</p></div>
      <button type="button" onClick={() => changeVisibility(type)} disabled={loading || saving || !config} className={`!w-full rounded-xl px-5 py-2.5 font-bold text-white disabled:opacity-50 sm:!w-auto ${visible ? "!bg-gray-700 hover:!bg-gray-800" : "!bg-cyan-700 hover:!bg-cyan-800"}`}>{saving === type ? "Guardando…" : visible ? "Ocultar" : "Mostrar"}</button>
    </section>
  );

  return (
    <main className="w-full max-w-4xl pb-10">
      <header className="mb-5 flex items-center gap-3 rounded-2xl border bg-white p-4 shadow-sm sm:p-5">
        <button type="button" onClick={() => navigate("/menu-gestion")} className="!flex !h-10 !w-10 shrink-0 items-center justify-center rounded-full border !bg-gray-50 !p-0 hover:!bg-gray-100" aria-label="Volver"><FaArrowLeft /></button>
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-cyan-100 text-xl text-cyan-700"><FaSun /></span>
        <div><h1 className="text-xl font-bold sm:text-2xl">Colonia Tecnológica</h1><p className="text-sm text-gray-500">Inscripciones, encuesta y seguimiento para 2027</p></div>
      </header>

      <div className="mb-5 grid gap-4">
        <VisibilityPanel type="registration" visible={registrationVisible} title="Formulario de inscripción" description="Visible en el Menú para Padres y habilitado para recibir inscripciones." />
        <VisibilityPanel type="survey" visible={surveyVisible} title="Encuesta de interés" description="Visible en el Menú para Padres y habilitada para responder." />
      </div>
      {error && <div className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <div className="grid gap-5 sm:grid-cols-2">
        <Link to="/colonia2027?preview=gestion" className="group rounded-2xl border border-sky-200 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-lg"><div className="flex items-start justify-between"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-100 text-2xl text-sky-700"><FaUserPlus /></span><FaExternalLinkAlt className="text-gray-400 group-hover:text-sky-700" /></div><h2 className="mt-5 text-lg font-bold">Formulario de inscripción</h2><p className="mt-2 text-sm text-gray-600">Revisá la vista pública que completarán las familias.</p></Link>
        <Link to="/colonia-inscripciones" className="group rounded-2xl border border-green-200 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-lg"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-green-100 text-2xl text-green-700"><FaClipboardList /></span><h2 className="mt-5 text-lg font-bold">Inscripciones recibidas</h2><p className="mt-2 text-sm text-gray-600">Contactá familias, actualizá estados y exportá el listado.</p></Link>
        <Link to="/encuesta-colonia-2027?preview=gestion" className="group rounded-2xl border border-cyan-200 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-lg"><div className="flex items-start justify-between"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-100 text-2xl text-cyan-700"><FaRobot /></span><FaExternalLinkAlt className="text-gray-400 group-hover:text-cyan-700" /></div><h2 className="mt-5 text-lg font-bold">Vista previa de la encuesta</h2><p className="mt-2 text-sm text-gray-600">Consultá el formulario original de análisis de interés.</p></Link>
        <Link to="/encuesta-colonia-resultados" className="group rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm transition hover:-translate-y-1 hover:shadow-lg"><span className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-100 text-2xl text-indigo-700"><FaChartBar /></span><h2 className="mt-5 text-lg font-bold">Resultados de la encuesta</h2><p className="mt-2 text-sm text-gray-600">Consultá estadísticas, cruces y respuestas recibidas.</p></Link>
      </div>
    </main>
  );
}
