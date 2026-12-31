import { useEffect, useMemo, useState } from "react";

const MESES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
const SEDES = ["Calle Mendoza", "Fisherton"];
const MONEDA = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 });
const FECHA_LOCAL = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit" });

function mesDe(valor) {
  if (!valor) return "";
  if (String(valor).length === 10) return String(valor).slice(0, 7);
  const fecha = new Date(valor);
  if (Number.isNaN(fecha.getTime())) return "";
  const partes = FECHA_LOCAL.formatToParts(fecha);
  return `${partes.find((parte) => parte.type === "year")?.value}-${partes.find((parte) => parte.type === "month")?.value}`;
}

function sedeDe(valor) {
  const sede = String(valor || "").trim();
  return sede || "Sin sede";
}

function filaVacia() {
  return { recaudado: 0, presentes: 0, ausencias: 0, nuevos: 0, bajas: 0 };
}

async function traerTodos(url, tabla, columnas, headers, signal) {
  const filas = [];
  let offset = 0;
  while (true) {
    const params = new URLSearchParams({ select: columnas, order: "id.asc", limit: "1000", offset: String(offset) });
    const respuesta = await fetch(`${url}/rest/v1/${tabla}?${params}`, { headers, signal });
    if (!respuesta.ok) throw new Error(`No se pudieron cargar ${tabla} (${respuesta.status}).`);
    const pagina = await respuesta.json();
    if (!Array.isArray(pagina)) throw new Error(`Respuesta inválida de ${tabla}.`);
    filas.push(...pagina);
    if (pagina.length < 1000) return filas;
    offset += pagina.length;
  }
}

function prepararBalance(anio, pagos, asistencias, inscripciones, matriculas) {
  const balance = new Map();
  const inscripcionPorId = new Map(inscripciones.map((inscripcion) => [inscripcion.id, inscripcion]));
  const celda = (sede, mes) => {
    const clave = `${sede}|${mes}`;
    if (!balance.has(clave)) balance.set(clave, filaVacia());
    return balance.get(clave);
  };

  for (const pago of pagos) {
    const mes = mesDe(pago.creado_en);
    if (!mes.startsWith(`${anio}-`)) continue;
    const sede = sedeDe(inscripcionPorId.get(pago.alumno_id)?.sede);
    celda(sede, mes).recaudado += Number(pago.monto_total) || 0;
  }
  for (const asistencia of asistencias) {
    const mes = mesDe(asistencia.fecha);
    if (!mes.startsWith(`${anio}-`)) continue;
    const fila = celda(sedeDe(asistencia.sede), mes);
    if (asistencia.tipo === "regular" || asistencia.tipo === "recuperacion") fila.presentes += 1;
    if (asistencia.tipo === "ausente") fila.ausencias += 1;
  }
  for (const inscripcion of inscripciones) {
    const mes = mesDe(inscripcion.creado_en);
    if (mes.startsWith(`${anio}-`)) celda(sedeDe(inscripcion.sede), mes).nuevos += 1;
  }
  for (const matricula of matriculas) {
    if (matricula.estado !== "baja") continue;
    const mes = mesDe(matricula.fecha_fin || matricula.actualizado_en);
    if (mes.startsWith(`${anio}-`)) celda(sedeDe(matricula.sede), mes).bajas += 1;
  }

  const sedes = [...SEDES, ...new Set([...balance.keys()].map((clave) => clave.split("|")[0]).filter((sede) => !SEDES.includes(sede)))];
  return { balance, sedes };
}

function sumar(filas) {
  return filas.reduce((total, fila) => ({
    recaudado: total.recaudado + fila.recaudado,
    presentes: total.presentes + fila.presentes,
    ausencias: total.ausencias + fila.ausencias,
    nuevos: total.nuevos + fila.nuevos,
    bajas: total.bajas + fila.bajas,
  }), filaVacia());
}

function tasa(fila) {
  const registros = fila.presentes + fila.ausencias;
  return registros ? `${Math.round((fila.presentes / registros) * 100)} %` : "—";
}

function Celdas({ fila }) {
  return <>
    <td className="px-3 py-2 text-right tabular-nums">{MONEDA.format(fila.recaudado)}</td>
    <td className="px-3 py-2 text-right tabular-nums">{fila.presentes}</td>
    <td className="px-3 py-2 text-right tabular-nums">{fila.ausencias}</td>
    <td className="px-3 py-2 text-right tabular-nums">{tasa(fila)}</td>
    <td className="px-3 py-2 text-right tabular-nums">{fila.nuevos}</td>
    <td className="px-3 py-2 text-right tabular-nums">{fila.bajas}</td>
  </>;
}

export default function BalanceAnual() {
  const [anio, setAnio] = useState(new Date().getFullYear());
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      setCargando(true);
      setError("");
      try {
        const configResponse = await fetch("/config.json", { signal: controller.signal });
        if (!configResponse.ok) throw new Error("No se pudo cargar la configuración.");
        const config = await configResponse.json();
        const headers = { apikey: config.supabaseKey, Authorization: `Bearer ${config.supabaseKey}` };
        const [pagos, asistencias, inscripciones, matriculas] = await Promise.all([
          traerTodos(config.supabaseUrl, "pagos", "id,alumno_id,monto_total,creado_en", headers, controller.signal),
          traerTodos(config.supabaseUrl, "asistencias", "id,fecha,sede,tipo", headers, controller.signal),
          traerTodos(config.supabaseUrl, "inscripciones", "id,sede,creado_en", headers, controller.signal),
          traerTodos(config.supabaseUrl, "matriculas", "id,sede,estado,fecha_fin,actualizado_en", headers, controller.signal),
        ]);
        if (!controller.signal.aborted) setDatos({ pagos, asistencias, inscripciones, matriculas });
      } catch (currentError) {
        if (!controller.signal.aborted) setError(currentError.message || "No se pudo calcular el balance anual.");
      } finally {
        if (!controller.signal.aborted) setCargando(false);
      }
    })();
    return () => controller.abort();
  }, []);

  const resultado = useMemo(() => datos && prepararBalance(anio, datos.pagos, datos.asistencias, datos.inscripciones, datos.matriculas), [anio, datos]);
  const todasLasFilas = resultado?.sedes.flatMap((sede) => MESES.map((_, indice) => resultado.balance.get(`${sede}|${anio}-${String(indice + 1).padStart(2, "0")}`) || filaVacia())) || [];
  const total = sumar(todasLasFilas);

  return <section className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-xl font-bold text-gray-900">Balance anual por sede</h2>
        <p className="mt-1 text-sm text-gray-600">Ingresos cobrados, clases registradas y movimientos de alumnos mes a mes.</p>
      </div>
      <label className="text-sm font-semibold text-gray-700">Año
        <select value={anio} onChange={(event) => setAnio(Number(event.target.value))} className="ml-2 rounded-lg border border-gray-300 bg-white px-3 py-2">
          {Array.from({ length: Math.max(1, new Date().getFullYear() - 2025) }, (_, indice) => 2026 + indice).reverse().map((valor) => <option key={valor} value={valor}>{valor}</option>)}
        </select>
      </label>
    </div>

    {cargando && <p className="rounded-lg bg-blue-50 p-4 text-sm text-blue-800">Calculando el balance…</p>}
    {error && <p role="alert" className="rounded-lg bg-red-50 p-4 text-sm text-red-700">{error}</p>}
    {!cargando && !error && resultado && <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl bg-emerald-50 p-4"><div className="text-sm text-emerald-800">Recaudado</div><div className="text-xl font-bold text-emerald-900">{MONEDA.format(total.recaudado)}</div></div>
        <div className="rounded-xl bg-blue-50 p-4"><div className="text-sm text-blue-800">Asistencias</div><div className="text-xl font-bold text-blue-900">{total.presentes} <span className="text-sm font-normal">({tasa(total)})</span></div></div>
        <div className="rounded-xl bg-violet-50 p-4"><div className="text-sm text-violet-800">Nuevos inscriptos</div><div className="text-xl font-bold text-violet-900">{total.nuevos}</div></div>
        <div className="rounded-xl bg-rose-50 p-4"><div className="text-sm text-rose-800">Bajas</div><div className="text-xl font-bold text-rose-900">{total.bajas}</div></div>
      </div>
      {resultado.sedes.map((sede) => {
        const filas = MESES.map((_, indice) => resultado.balance.get(`${sede}|${anio}-${String(indice + 1).padStart(2, "0")}`) || filaVacia());
        return <div key={sede} className="overflow-hidden rounded-xl border border-gray-200">
          <h3 className="border-b bg-gray-50 px-4 py-3 font-bold text-gray-800">{sede}</h3>
          <div className="overflow-x-auto"><table className="w-full min-w-[690px] text-sm">
            <thead className="bg-gray-50 text-gray-600"><tr><th className="px-3 py-2 text-left">Mes</th><th className="px-3 py-2 text-right">Recaudado</th><th className="px-3 py-2 text-right">Presentes</th><th className="px-3 py-2 text-right">Ausencias</th><th className="px-3 py-2 text-right">Asistencia</th><th className="px-3 py-2 text-right">Nuevos</th><th className="px-3 py-2 text-right">Bajas</th></tr></thead>
            <tbody>{filas.map((fila, indice) => <tr key={MESES[indice]} className="border-t"><th className="px-3 py-2 text-left font-normal">{MESES[indice]}</th><Celdas fila={fila} /></tr>)}</tbody>
            <tfoot><tr className="border-t-2 bg-gray-50 font-bold"><th className="px-3 py-2 text-left">Total {sede}</th><Celdas fila={sumar(filas)} /></tr></tfoot>
          </table></div>
        </div>;
      })}
      <p className="text-xs leading-relaxed text-gray-600">Recaudado: suma de pagos según fecha de cobro y sede de la ficha del alumno. Presentes incluye clases regulares y recuperaciones; la tasa compara presentes con ausencias registradas. Nuevos: inscripciones creadas en el mes. Bajas: matrículas dadas de baja, según fecha de fin o, si falta, última actualización. Esas bajas sin fecha de fin son una aproximación histórica.</p>
    </>}
  </section>;
}
