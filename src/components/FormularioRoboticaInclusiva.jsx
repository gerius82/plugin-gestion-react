import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { FaArrowLeft } from "react-icons/fa";
import AutorizacionImagenesModal from "./AutorizacionImagenesModal";

const CICLO = "TDV_2027";
const CURSO = "Robótica Inclusiva";
const SEDE = "Fisherton";
const HORA = "10:00 a 12:00";
const DIAS = ["Lunes", "Miércoles"];
const VERSION_AUTORIZACION = "2026-11-03-v1";
const CUPO_POR_DIA = 7;
const CUOTA_UN_DIA = 120000;
const CUOTA_DOS_DIAS = 180000;
const formatoPrecio = (importe) => `$${importe.toLocaleString("es-AR")}`;

const normalizar = (valor) => String(valor || "").trim().toLocaleLowerCase("es-AR").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const fechaArgentina = () => new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Argentina/Buenos_Aires", year: "numeric", month: "2-digit", day: "2-digit",
}).format(new Date());
const headers = (config) => ({ apikey: config.supabaseKey, Authorization: `Bearer ${config.supabaseKey}` });
const datosIniciales = {
  nombre: "", apellido: "", edad: "", escuela: "", responsable: "", telefono: "", email: "", comentarios: "",
};

export default function FormularioRoboticaInclusiva() {
  const [params] = useSearchParams();
  const esGestion = params.get("origen") === "gestion";
  const volver = esGestion ? "/formularios-inscripcion" : "/menu-inscripcion-padres";
  const [config, setConfig] = useState(null);
  const [cursoId, setCursoId] = useState(null);
  const [estado, setEstado] = useState("cargando");
  const [datos, setDatos] = useState(datosIniciales);
  const [dias, setDias] = useState([]);
  const [resumen, setResumen] = useState(false);
  const [autorizacion, setAutorizacion] = useState(false);
  const [procesando, setProcesando] = useState(false);
  const [error, setError] = useState("");
  const [completado, setCompletado] = useState(false);
  const cuotaMensual = dias.length === 2 ? CUOTA_DOS_DIAS : CUOTA_UN_DIA;

  useEffect(() => {
    let activo = true;
    (async () => {
      try {
        const cfg = await fetch("/config.json").then((res) => res.json());
        const [resCiclo, resCurso] = await Promise.all([
          fetch(`${cfg.supabaseUrl}/rest/v1/ciclos?select=activo,fecha_inicio,fecha_fin&codigo=eq.${CICLO}&limit=1`, { headers: headers(cfg) }),
          fetch(`${cfg.supabaseUrl}/rest/v1/cursos?select=id,nombre&ciclo=eq.${CICLO}&activo=eq.true&nombre=eq.${encodeURIComponent(CURSO)}&limit=1`, { headers: headers(cfg) }),
        ]);
        if (!resCiclo.ok || !resCurso.ok) throw new Error("No se pudo consultar la inscripción.");
        const [ciclos, cursos] = await Promise.all([resCiclo.json(), resCurso.json()]);
        const ciclo = ciclos[0];
        const hoy = fechaArgentina();
        const abierto = esGestion || Boolean(ciclo?.activo && (!ciclo.fecha_inicio || hoy >= ciclo.fecha_inicio) && (!ciclo.fecha_fin || hoy <= ciclo.fecha_fin));
        if (!activo) return;
        setConfig(cfg);
        setCursoId(cursos[0]?.id || null);
        setEstado(!abierto ? "cerrado" : cursos[0]?.id ? "abierto" : "sin-curso");
      } catch {
        if (activo) setEstado("error");
      }
    })();
    return () => { activo = false; };
  }, [esGestion]);

  const cambiarDia = (dia) => {
    setDias((actual) => actual.includes(dia) ? actual.filter((d) => d !== dia) : DIAS.filter((d) => actual.includes(d) || d === dia));
  };

  const continuar = (event) => {
    event.preventDefault();
    setError("");
    if (Number(datos.edad) < 14 || Number(datos.edad) > 18) {
      setError("Este taller está destinado a jóvenes de 14 a 18 años.");
      return;
    }
    if (!/^[1-9]\d{9}$/.test(datos.telefono.replace(/\D/g, ""))) {
      setError("Ingresá un teléfono de 10 dígitos, sin 0 inicial.");
      return;
    }
    if (!dias.length) {
      setError("Elegí al menos un día.");
      return;
    }
    setResumen(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const confirmar = async (autorizaImagenes) => {
    if (typeof autorizaImagenes !== "boolean" || procesando || !config || !cursoId) return;
    setProcesando(true);
    setAutorizacion(false);
    setError("");
    try {
      const base = `${config.supabaseUrl}/rest/v1`;
      const apiHeaders = headers(config);
      const resTurnos = await fetch(`${base}/turnos?select=dia,hora,activo,cupo_maximo&ciclo_codigo=eq.${CICLO}&sede=eq.${SEDE}&hora=eq.${encodeURIComponent(HORA)}&activo=eq.true`, { headers: apiHeaders });
      if (!resTurnos.ok) throw new Error("No se pudieron comprobar los turnos.");
      const turnos = await resTurnos.json();
      if (dias.some((dia) => !turnos.some((turno) => turno.dia === dia))) throw new Error("Uno de los días seleccionados ya no está disponible.");

      const nombre = datos.nombre.trim();
      const apellido = datos.apellido.trim();
      const telefono = datos.telefono.replace(/\D/g, "");
      const email = datos.email.trim().toLowerCase();
      const resPersonas = await fetch(`${base}/inscripciones?select=id,persona_id,nombre,apellido,telefono,email&tipo_inscripcion=eq.${CICLO}&apellido=ilike.${encodeURIComponent(`${apellido.slice(0, 4)}*`)}&limit=100`, { headers: apiHeaders });
      if (!resPersonas.ok) throw new Error("No se pudo comprobar si el alumno ya estaba registrado.");
      const personas = await resPersonas.json();
      const persona = personas.find((item) => normalizar(item.nombre) === normalizar(nombre) && normalizar(item.apellido) === normalizar(apellido) && (String(item.telefono || "").replace(/\D/g, "") === telefono || normalizar(item.email) === normalizar(email)));
      const datosAlumno = {
        nombre, apellido, edad: Number(datos.edad), escuela: datos.escuela.trim(), responsable: datos.responsable.trim(),
        telefono, email, comentarios: datos.comentarios.trim(), sede: SEDE, curso: CURSO,
        turno_1: dias.map((dia) => `${dia} ${HORA}`).join(" / "), tipo_inscripcion: CICLO,
        activo: true, lista_espera: false, autoriza_imagenes: autorizaImagenes,
        autorizacion_imagenes_en: new Date().toISOString(), autorizacion_imagenes_version: VERSION_AUTORIZACION,
      };
      const writeHeaders = { ...apiHeaders, "Content-Type": "application/json", Prefer: "return=representation" };
      let alumnoId = persona?.persona_id || persona?.id;
      if (alumnoId) {
        const res = await fetch(`${base}/inscripciones?id=eq.${alumnoId}`, { method: "PATCH", headers: writeHeaders, body: JSON.stringify(datosAlumno) });
        if (!res.ok || !(await res.json()).length) throw new Error("No se pudo actualizar la ficha del alumno.");
      } else {
        const res = await fetch(`${base}/inscripciones`, { method: "POST", headers: writeHeaders, body: JSON.stringify(datosAlumno) });
        const created = await res.json();
        alumnoId = created?.[0]?.id;
        if (!res.ok || !alumnoId) throw new Error("No se pudo crear la ficha del alumno.");
        const resPersona = await fetch(`${base}/inscripciones?id=eq.${alumnoId}`, { method: "PATCH", headers: apiHeadersWithJson(apiHeaders), body: JSON.stringify({ persona_id: alumnoId }) });
        if (!resPersona.ok) throw new Error("Se creó la ficha, pero no se pudo completar su identificación. Contactanos antes de reenviar el formulario.");
      }

      const resMatriculas = await fetch(`${base}/matriculas?select=dia,curso_id&alumno_id=eq.${alumnoId}&ciclo_codigo=eq.${CICLO}&curso_id=eq.${cursoId}&estado=eq.activa`, { headers: apiHeaders });
      if (!resMatriculas.ok) throw new Error("No se pudieron comprobar las matrículas existentes.");
      const existentes = await resMatriculas.json();
      const pendientes = dias.filter((dia) => !existentes.some((item) => item.dia === dia));
      if (pendientes.length) {
        const ocupaciones = await Promise.all(pendientes.map(async (dia) => {
          const res = await fetch(`${base}/matriculas?select=id&ciclo_codigo=eq.${CICLO}&curso_id=eq.${cursoId}&sede=eq.${SEDE}&dia=eq.${encodeURIComponent(dia)}&hora=eq.${encodeURIComponent(HORA)}&estado=eq.activa&lista_espera=eq.false&limit=${CUPO_POR_DIA}`, { headers: apiHeaders });
          if (!res.ok) throw new Error("No se pudo comprobar el cupo de los turnos.");
          return { dia, anotados: (await res.json()).length };
        }));
        const completo = ocupaciones.find((item) => item.anotados >= CUPO_POR_DIA);
        if (completo) throw new Error(`El turno del ${completo.dia.toLowerCase()} está completo. Elegí otro día o contactanos.`);
        const payload = pendientes.map((dia) => ({
          alumno_id: alumnoId, ciclo_codigo: CICLO, curso_id: cursoId, curso_nombre: CURSO,
          sede: SEDE, dia, hora: HORA, estado: "activa", lista_espera: false, fecha_inicio: "2027-01-11",
        }));
        const res = await fetch(`${base}/matriculas`, { method: "POST", headers: writeHeaders, body: JSON.stringify(payload) });
        if (!res.ok) throw new Error("La ficha se guardó, pero no se pudieron registrar todos los turnos. Contactanos antes de reenviar el formulario.");
      }
      setCompletado(true);
      setResumen(false);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err) {
      setError(err.message || "No se pudo completar la inscripción.");
    } finally {
      setProcesando(false);
    }
  };

  const input = (id, etiqueta, type = "text", extra = {}) => (
    <label className="block text-sm font-semibold text-slate-700" key={id}>
      {etiqueta}
      <input
        type={type} value={datos[id]} required={extra.required ?? true} min={extra.min} max={extra.max}
        onChange={(e) => setDatos((actual) => ({ ...actual, [id]: e.target.value }))}
        className="mt-1 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200"
      />
    </label>
  );

  return (
    <div className="mx-auto w-full max-w-2xl pb-12">
      <div className="rounded-3xl bg-gradient-to-br from-emerald-700 to-teal-700 p-6 text-white shadow-lg sm:p-8">
        <p className="text-sm font-bold uppercase tracking-widest text-emerald-100">Enero y febrero 2027</p>
        <h1 className="mt-2 text-3xl font-extrabold">Robótica Inclusiva</h1>
        <p className="mt-3 text-emerald-50">Fisherton · Eva Perón 8128 · Lunes y/o miércoles de 10:00 a 12:00 · 14 a 18 años</p>
      </div>
      <section className="mt-5 rounded-2xl border border-emerald-100 bg-white p-5 text-slate-700 shadow-md sm:p-8" aria-labelledby="sobre-taller">
        <h2 id="sobre-taller" className="text-xl font-bold text-slate-900">Un espacio para aprender a su manera</h2>
        <p className="mt-3 leading-relaxed">
          Esta propuesta de robótica y programación está destinada a adolescentes de 14 a 18 años dentro del espectro autista (TEA).
          Respetamos los tiempos, intereses y necesidades de cada participante para que pueda aprender, crear y disfrutar de nuevas experiencias.
        </p>
        <p className="mt-3 leading-relaxed">
          A través de construcciones con LEGO, programación y desafíos tecnológicos, buscamos favorecer la autonomía, la creatividad y el encuentro con otros. No se requieren conocimientos previos de robótica.
        </p>
        <div className="mt-5 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-950">
          <p><strong>Comienzo:</strong> lunes 11 de enero de 2027. El taller se desarrolla durante enero y febrero.</p>
          <p className="mt-1"><strong>Encuentros:</strong> lunes y/o miércoles, de 10:00 a 12:00, en Eva Perón 8128 (Fisherton).</p>
          <p className="mt-1"><strong>Frecuencia:</strong> uno o dos días por semana, a elección de la familia.</p>
          <p className="mt-1"><strong>Cuota mensual:</strong> {formatoPrecio(CUOTA_UN_DIA)} por un día semanal o {formatoPrecio(CUOTA_DOS_DIAS)} por dos días semanales.</p>
        </div>
      </section>
      <div className="mt-5 rounded-2xl bg-white p-5 shadow-md sm:p-8">
        {esGestion && <p className="mb-5 rounded-xl bg-blue-50 p-3 text-sm text-blue-900">Vista administrativa: podés completar una inscripción desde aquí.</p>}
        {estado === "cargando" && <p>Cargando formulario…</p>}
        {estado === "cerrado" && <p>La inscripción no está disponible en este momento.</p>}
        {estado === "sin-curso" && <p>El taller todavía no está configurado para recibir inscripciones.</p>}
        {estado === "error" && <p>No pudimos cargar el formulario. Probá nuevamente más tarde.</p>}
        {estado === "abierto" && completado && (
          <div role="status" className="rounded-xl bg-emerald-50 p-5 text-emerald-900">
            <h2 className="text-xl font-bold">Solicitud registrada</h2>
            <p className="mt-2">Anotamos a {datos.nombre.trim()} {datos.apellido.trim()} para {dias.join(" y ")} de 10:00 a 12:00 en Fisherton. Nos comunicaremos con la familia.</p>
            <button type="button" className="mt-4 rounded-lg bg-emerald-700 px-4 py-2 text-white" onClick={() => { setDatos(datosIniciales); setDias([]); setCompletado(false); }}>Inscribir otro alumno</button>
          </div>
        )}
        {estado === "abierto" && !completado && (
          <>
            {error && <p role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
            {!resumen ? (
              <form onSubmit={continuar} className="space-y-6">
                <section className="space-y-4">
                  <h2 className="text-xl font-bold text-slate-900">Datos del alumno</h2>
                  <div className="grid gap-4 sm:grid-cols-2">{input("nombre", "Nombre")}{input("apellido", "Apellido")}{input("edad", "Edad", "number", { min: 14, max: 18 })}{input("escuela", "Escuela", "text", { required: false })}</div>
                </section>
                <section className="space-y-4 border-t border-slate-200 pt-6">
                  <h2 className="text-xl font-bold text-slate-900">Datos del responsable</h2>
                  {input("responsable", "Nombre del responsable")}
                  <div className="grid gap-4 sm:grid-cols-2">{input("telefono", "Teléfono de 10 dígitos", "tel")}{input("email", "Email", "email")}</div>
                </section>
                <fieldset className="space-y-3 border-t border-slate-200 pt-6">
                  <legend className="pt-6 text-xl font-bold text-slate-900">Elegí uno o dos días</legend>
                  <p className="text-sm text-slate-600">Cada día tiene 7 lugares. Ambos turnos son de 10:00 a 12:00 en Fisherton.</p>
                  {DIAS.map((dia) => <label key={dia} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 ${dias.includes(dia) ? "border-emerald-500 bg-emerald-50" : "border-slate-200"}`}><input type="checkbox" checked={dias.includes(dia)} onChange={() => cambiarDia(dia)} className="h-5 w-5 accent-emerald-700" /><span className="font-semibold">{dia} · 10:00 a 12:00</span></label>)}
                  <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-950" aria-live="polite">
                    <strong>Cuota mensual:</strong> {dias.length ? `${formatoPrecio(cuotaMensual)} por ${dias.length === 1 ? "un día" : "dos días"} por semana` : `${formatoPrecio(CUOTA_UN_DIA)} por un día o ${formatoPrecio(CUOTA_DOS_DIAS)} por dos días por semana`}.
                  </p>
                </fieldset>
                <label className="block border-t border-slate-200 pt-6 text-sm font-semibold text-slate-700">Comentarios o información adicional
                  <textarea value={datos.comentarios} onChange={(e) => setDatos((actual) => ({ ...actual, comentarios: e.target.value }))} rows="3" className="mt-1 block w-full rounded-xl border border-slate-300 p-3 text-base" />
                </label>
                <button type="submit" className="w-full rounded-xl bg-emerald-700 px-5 py-3 font-bold text-white hover:bg-emerald-800">Revisar solicitud</button>
              </form>
            ) : (
              <div className="space-y-4 text-slate-700">
                <h2 className="text-xl font-bold text-slate-900">Revisá la solicitud</h2>
                <p><strong>Alumno:</strong> {datos.nombre} {datos.apellido} · {datos.edad} años</p>
                <p><strong>Escuela:</strong> {datos.escuela || "No informada"}</p>
                <p><strong>Responsable:</strong> {datos.responsable} · {datos.telefono} · {datos.email}</p>
                <p><strong>Turnos:</strong> {dias.join(" y ")} de 10:00 a 12:00</p>
                <p><strong>Cuota mensual:</strong> {formatoPrecio(cuotaMensual)}</p>
                <p><strong>Sede:</strong> Fisherton, Eva Perón 8128</p>
                <p><strong>Comienzo y duración:</strong> desde el 11 de enero hasta febrero de 2027</p>
                {datos.comentarios && <p><strong>Comentarios:</strong> {datos.comentarios}</p>}
                <p className="rounded-xl bg-emerald-50 p-3 text-sm">Al continuar podrás decidir sobre la autorización de fotos y videos. No se te pedirá un pago en este formulario.</p>
                <div className="flex flex-wrap gap-3"><button type="button" disabled={procesando} onClick={() => setAutorizacion(true)} className="rounded-xl bg-emerald-700 px-5 py-3 font-bold text-white">Continuar</button><button type="button" disabled={procesando} onClick={() => setResumen(false)} className="rounded-xl bg-slate-200 px-5 py-3 font-semibold text-slate-800">Editar datos</button></div>
              </div>
            )}
          </>
        )}
        <div className="mt-8 flex justify-center border-t border-slate-200 pt-6">
          <Link to={volver} className="inline-flex items-center gap-2 rounded-full border border-gray-200 bg-white px-6 py-2.5 text-sm font-semibold text-gray-700 shadow-sm transition hover:bg-gray-50 hover:shadow-md">
            <FaArrowLeft aria-hidden="true" /> Volver a {esGestion ? "Formularios de inscripción" : "Información de talleres"}
          </Link>
        </div>
      </div>
      <AutorizacionImagenesModal abierto={autorizacion} nombreAlumno={datos.nombre} procesando={procesando} onDecidir={confirmar} onVolver={() => setAutorizacion(false)} />
    </div>
  );
}

function apiHeadersWithJson(apiHeaders) {
  return { ...apiHeaders, "Content-Type": "application/json" };
}
