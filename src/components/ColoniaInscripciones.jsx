import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { FaArrowLeft, FaDownload, FaSyncAlt, FaWhatsapp } from "react-icons/fa";
import { getSupabaseAuthClient } from "../lib/supabaseAuth";

const labels = {
  sede_preferida: { centro: "Rosario Centro", fisherton: "Fisherton" },
  turno_preferido: { manana: "Mañana · 8:30 a 12:00", tarde: "Tarde · 13:30 a 17:00" },
  periodo: {
    enero: "Enero completo",
    enero_primera_quincena: "Primera quincena de enero",
    enero_segunda_quincena: "Segunda quincena de enero",
    febrero: "Febrero completo",
    febrero_primera_quincena: "Primera quincena de febrero",
    febrero_segunda_quincena: "Segunda quincena de febrero",
    ambos: "Enero y febrero completos",
    enero_primera_quincena_y_febrero: "Primera quincena de enero + febrero completo",
    enero_segunda_quincena_y_febrero: "Segunda quincena de enero + febrero completo",
    enero_y_febrero_primera_quincena: "Enero completo + primera quincena de febrero",
    enero_y_febrero_segunda_quincena: "Enero completo + segunda quincena de febrero",
    enero_primera_y_febrero_primera: "Primera quincena de enero + primera de febrero",
    enero_primera_y_febrero_segunda: "Primera quincena de enero + segunda de febrero",
    enero_segunda_y_febrero_primera: "Segunda quincena de enero + primera de febrero",
    enero_segunda_y_febrero_segunda: "Segunda quincena de enero + segunda de febrero",
  },
  estado: { pendiente: "Pendiente", contactado: "Contactado", confirmado: "Confirmado", baja: "Baja" },
};

const formatDate = (value) => new Intl.DateTimeFormat("es-AR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
const csvCell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
const ageOnStart = (value) => {
  const birth = new Date(`${value}T12:00:00`);
  const start = new Date("2027-01-04T12:00:00");
  let age = start.getFullYear() - birth.getFullYear();
  if (start.getMonth() < birth.getMonth() || (start.getMonth() === birth.getMonth() && start.getDate() < birth.getDate())) age -= 1;
  return age;
};

export default function ColoniaInscripciones() {
  const navigate = useNavigate();
  const [config, setConfig] = useState(null);
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [filters, setFilters] = useState({ search: "", sede: "", turno: "", periodo: "", estado: "" });

  useEffect(() => { fetch("/config.json").then((response) => response.json()).then(setConfig).catch(() => setError("No se pudo cargar la configuración.")); }, []);

  const adminHeaders = async () => {
    const client = await getSupabaseAuthClient();
    const { data } = await client.auth.getSession();
    return { apikey: config.supabaseKey, Authorization: `Bearer ${data.session?.access_token || ""}` };
  };

  const load = async () => {
    if (!config) return;
    try {
      setLoading(true); setError("");
      const response = await fetch(`${config.supabaseUrl}/functions/v1/inscripcion-colonia-2027`, { headers: await adminHeaders() });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error(result.error || "No se pudieron cargar las inscripciones.");
      setRows(result.registrations || []);
    } catch (currentError) { setError(currentError.message); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [config]);

  const filtered = useMemo(() => rows.filter((row) => {
    const search = filters.search.trim().toLowerCase();
    if (search && !`${row.nombre} ${row.apellido} ${row.adulto_responsable} ${row.telefono}`.toLowerCase().includes(search)) return false;
    return ["sede", "turno", "periodo", "estado"].every((key) => {
      const field = key === "sede" ? "sede_preferida" : key === "turno" ? "turno_preferido" : key;
      return !filters[key] || row[field] === filters[key];
    });
  }), [filters, rows]);

  const changeStatus = async (row, estado) => {
    try {
      setBusyId(row.id); setError("");
      const response = await fetch(`${config.supabaseUrl}/functions/v1/inscripcion-colonia-2027`, {
        method: "POST",
        headers: { ...(await adminHeaders()), "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_status", id: row.id, estado }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.ok) throw new Error(result.error || "No se pudo actualizar el estado.");
      setRows((current) => current.map((item) => item.id === row.id ? { ...item, estado } : item));
    } catch (currentError) { setError(currentError.message); }
    finally { setBusyId(""); }
  };

  const exportCsv = () => {
    const headers = ["Fecha", "Alumno", "Nacimiento", "Edad al inicio", "Responsable", "Teléfono", "Email", "Sede", "Turno", "Período", "Estado", "Observaciones"];
    const lines = filtered.map((row) => [formatDate(row.created_at), `${row.nombre} ${row.apellido}`, row.fecha_nacimiento, ageOnStart(row.fecha_nacimiento), row.adulto_responsable, row.telefono, row.email || "", labels.sede_preferida[row.sede_preferida], labels.turno_preferido[row.turno_preferido], labels.periodo[row.periodo], labels.estado[row.estado], row.observaciones || ""].map(csvCell).join(";"));
    const blob = new Blob(["\ufeff", [headers.map(csvCell).join(";"), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const anchor = document.createElement("a"); anchor.href = url; anchor.download = `inscripciones-colonia-2027-${new Date().toISOString().slice(0, 10)}.csv`; anchor.click(); URL.revokeObjectURL(url);
  };

  return (
    <main className="w-full max-w-7xl pb-10">
      <header className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-white p-4 shadow-sm">
        <div className="flex items-center gap-3"><button type="button" onClick={() => navigate("/colonia-gestion")} className="!flex !h-10 !w-10 items-center justify-center rounded-full border !bg-gray-50 !p-0 hover:!bg-gray-100"><FaArrowLeft /></button><div><h1 className="text-xl font-bold sm:text-2xl">Inscripciones · Colonia 2027</h1><p className="text-sm text-gray-500">Solicitudes recibidas desde el formulario público</p></div></div>
        <div className="flex gap-2"><button type="button" onClick={load} disabled={loading} className="!flex !w-auto items-center gap-2 rounded-lg border !bg-white px-3 py-2 text-sm font-semibold"><FaSyncAlt className={loading ? "animate-spin" : ""} /> Actualizar</button><button type="button" onClick={exportCsv} disabled={!filtered.length} className="!flex !w-auto items-center gap-2 rounded-lg !bg-cyan-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"><FaDownload /> Exportar</button></div>
      </header>

      {error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">{error}</div>}

      <section className="mb-5 rounded-2xl border bg-white p-4 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} placeholder="Buscar alumno, responsable o teléfono" className="rounded-lg border px-3 py-2 text-sm lg:col-span-2" />
          {["sede", "turno", "periodo"].map((key) => {
            const map = labels[key === "sede" ? "sede_preferida" : key === "turno" ? "turno_preferido" : key];
            return <select key={key} value={filters[key]} onChange={(event) => setFilters({ ...filters, [key]: event.target.value })} className="rounded-lg border px-3 py-2 text-sm"><option value="">{key === "sede" ? "Todas las sedes" : key === "turno" ? "Todos los turnos" : "Todos los períodos"}</option>{Object.entries(map).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>;
          })}
          <select value={filters.estado} onChange={(event) => setFilters({ ...filters, estado: event.target.value })} className="rounded-lg border px-3 py-2 text-sm"><option value="">Todos los estados</option>{Object.entries(labels.estado).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </div>
      </section>

      <div className="mb-4 grid gap-3 sm:grid-cols-4">{Object.entries(labels.estado).map(([key, label]) => <div key={key} className="rounded-xl border bg-white p-4 shadow-sm"><strong className="text-2xl text-cyan-800">{rows.filter((row) => row.estado === key).length}</strong><span className="ml-2 text-sm text-gray-500">{label}</span></div>)}</div>

      {!loading && !filtered.length ? <div className="rounded-2xl border border-dashed bg-white p-10 text-center text-gray-500">Todavía no hay inscripciones para estos filtros.</div> : (
        <section className="overflow-hidden rounded-2xl border bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[1180px] text-sm"><thead className="bg-gray-50 text-left text-gray-600"><tr>{["Fecha", "Alumno", "Responsable", "Sede", "Turno", "Período", "Observaciones", "Estado"].map((label) => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead><tbody>{filtered.map((row) => <tr key={row.id} className="border-t align-top"><td className="whitespace-nowrap px-4 py-3">{formatDate(row.created_at)}</td><td className="px-4 py-3"><strong>{row.nombre} {row.apellido}</strong><br /><span className="text-xs text-gray-500">{ageOnStart(row.fecha_nacimiento)} años al inicio · {row.fecha_nacimiento}</span></td><td className="px-4 py-3"><strong>{row.adulto_responsable}</strong><br /><a href={`https://wa.me/549${String(row.telefono).replace(/\D/g, "").slice(-10)}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-green-700"><FaWhatsapp /> {row.telefono}</a>{row.email && <><br /><span className="text-xs text-gray-500">{row.email}</span></>}</td><td className="px-4 py-3">{labels.sede_preferida[row.sede_preferida]}</td><td className="px-4 py-3">{labels.turno_preferido[row.turno_preferido]}</td><td className="px-4 py-3">{labels.periodo[row.periodo]}</td><td className="max-w-xs whitespace-pre-wrap px-4 py-3">{row.observaciones || "—"}</td><td className="px-4 py-3"><select value={row.estado} disabled={busyId === row.id} onChange={(event) => changeStatus(row, event.target.value)} className="rounded-lg border px-2 py-2 text-sm">{Object.entries(labels.estado).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></td></tr>)}</tbody></table></div></section>
      )}
    </main>
  );
}
