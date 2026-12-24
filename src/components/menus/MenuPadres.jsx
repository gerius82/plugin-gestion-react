import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FaBirthdayCake, FaExchangeAlt, FaHistory, FaRobot, FaSun, FaTag, FaUserEdit, FaUserTimes } from "react-icons/fa";

export default function MenuPadres() {
  const [config, setConfig] = useState(null);
  const [cumplesHabilitado, setCumplesHabilitado] = useState(false);
  const [encuestaVisible, setEncuestaVisible] = useState(false);
  const [coloniaVisible, setColoniaVisible] = useState(false);

  useEffect(() => {
    fetch("/config.json")
      .then((res) => res.json())
      .then((cfg) => setConfig(cfg))
      .catch(() => setConfig(null));
  }, []);

  useEffect(() => {
    if (!config) return;
    (async () => {
      try {
        const res = await fetch(`${config.supabaseUrl}/rest/v1/cumples_config?select=habilitado&id=eq.global`, {
          headers: {
            apikey: config.supabaseKey,
            Authorization: `Bearer ${config.supabaseKey}`,
          },
        });
        const data = await res.json();
        const row = Array.isArray(data) ? data[0] : null;
        setCumplesHabilitado(Boolean(row?.habilitado));
      } catch {
        setCumplesHabilitado(false);
      }
    })();
  }, [config]);

  useEffect(() => {
    if (!config) return;
    fetch(`${config.supabaseUrl}/functions/v1/inscripcion-colonia-2027?action=status`, {
      headers: { apikey: config.supabaseKey },
    })
      .then((response) => response.json())
      .then((result) => setColoniaVisible(result?.visible === true))
      .catch(() => setColoniaVisible(false));
  }, [config]);

  useEffect(() => {
    if (!config) return;
    fetch(`${config.supabaseUrl}/functions/v1/encuesta-colonia-2027?action=status`, {
      headers: { apikey: config.supabaseKey },
    })
      .then((response) => response.json())
      .then((result) => setEncuestaVisible(result?.visible === true))
      .catch(() => setEncuestaVisible(false));
  }, [config]);

  return (
    <div className="max-w-2xl mx-auto mt-8 space-y-4">
      <h1 className="text-2xl font-bold mb-4 text-center">Menú para Padres</h1>

      <Link
        to="/menu-inscripcion-padres"
        className="bg-white border-l-8 border-green-500 text-gray-800 rounded-xl p-5 shadow hover:shadow-md transition hover:scale-[1.02] text-left flex items-center gap-4"
      >
        <FaUserEdit className="text-green-500 text-3xl" />
        <div className="flex flex-col gap-1">
          <span className="font-semibold text-lg">Información de talleres</span>
          <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-orange-600">
            <FaSun className="text-orange-500" />
            Incluye Taller de Verano 2027
          </span>
        </div>
      </Link>

      {coloniaVisible && (
        <div className="relative">
          <Link
            to="/colonia2027"
            className="bg-white border-l-8 border-sky-500 text-gray-800 rounded-xl p-5 shadow hover:shadow-md transition hover:scale-[1.02] text-left flex items-center gap-4"
          >
            <FaSun className="text-orange-500 text-3xl" />
            <div className="flex flex-col gap-1">
              <span className="font-semibold">Colonia Tecnológica de Verano 2027</span>
              <span className="text-xs text-gray-500">Inscripción para enero y febrero · De 5 a 10 años</span>
            </div>
          </Link>
          <span
            className="absolute top-2 right-6 rounded-full border border-sky-200 bg-sky-100 px-3 py-1 text-xs font-bold text-sky-700 shadow-md animate-blink"
            style={{ boxShadow: "0 0 10px rgba(14, 165, 233, 0.28)" }}
          >
            Nuevo
          </span>
        </div>
      )}

      {encuestaVisible && (
        <Link
          to="/encuesta-colonia-2027"
          className="bg-white border-l-8 border-cyan-500 text-gray-800 rounded-xl p-5 shadow hover:shadow-md transition hover:scale-[1.02] text-left flex items-center gap-4"
        >
          <FaRobot className="text-cyan-600 text-3xl" />
          <div className="flex flex-col gap-1">
            <span className="font-semibold">Encuesta: Colonia Tecnológica 2027</span>
            <span className="text-xs text-gray-500">Ayudanos a conocer el interés de las familias para el verano</span>
          </div>
        </Link>
      )}

      <Link
        to="/promos"
        className="bg-white border-l-8 border-teal-400 text-gray-800 rounded-xl p-5 shadow hover:shadow-md transition hover:scale-[1.02] text-left flex items-center gap-4"
      >
        <FaTag className="text-teal-500 text-3xl" />
        <div className="flex flex-col gap-1">
          <span className="font-semibold">Promos</span>
          <span className="text-xs text-gray-500">Descuentos y beneficios vigentes</span>
        </div>
      </Link>

      {cumplesHabilitado ? (
        <div className="relative">
          <Link
            to="/cumples-info?from=menu-padres"
            className="bg-white border-l-8 border-pink-500 text-gray-800 rounded-xl p-5 shadow hover:shadow-md transition hover:scale-[1.02] text-left flex items-center gap-4"
          >
            <FaBirthdayCake className="text-pink-500 text-3xl" />
            <div className="flex flex-col gap-1">
              <span className="font-semibold">Festeja tu cumple</span>
              <span className="text-xs text-gray-500">Cumples creativos para chicos de 7 a 12 años</span>
            </div>
          </Link>
        </div>
      ) : (
        <div className="bg-gray-100 border-l-8 border-gray-300 text-gray-500 rounded-xl p-5 shadow-sm text-left flex items-center gap-4 cursor-not-allowed">
          <FaBirthdayCake className="text-pink-500 text-3xl" />
          <div className="flex flex-col gap-1">
            <span className="font-semibold">Festeja tu cumple</span>
            <span className="text-xs font-bold px-3 py-1 rounded-full bg-gray-200 text-gray-600 w-fit">Próximamente</span>
          </div>
        </div>
      )}

      <Link
        to="/recuperar?from=menu-padres"
        className="bg-white border-l-8 border-yellow-500 text-gray-800 rounded-xl p-5 shadow hover:shadow-md transition hover:scale-[1.02] text-left flex items-center gap-4"
      >
        <FaHistory className="text-yellow-500 text-3xl" />
        <div className="flex flex-col gap-1">
          <span className="font-semibold">Recuperar clases</span>
          <span className="text-xs text-gray-500">Elegí una fecha disponible para recuperar</span>
        </div>
      </Link>

      <Link
        to="/cambio-turno?from=menu-padres"
        className="bg-white border-l-8 border-purple-500 text-gray-800 rounded-xl p-5 shadow hover:shadow-md transition hover:scale-[1.02] text-left flex items-center gap-4"
      >
        <FaExchangeAlt className="text-purple-500 text-3xl" />
        <div className="flex flex-col gap-1">
          <span className="font-semibold">Cambiar turnos</span>
          <span className="text-xs text-gray-500">Solicita el cambio de día / horario</span>
        </div>
      </Link>

      <Link
        to="/dar-de-baja?from=menu-padres"
        className="bg-white border-l-8 border-red-500 text-gray-800 rounded-xl p-5 shadow hover:shadow-md transition hover:scale-[1.02] text-left flex items-center gap-4"
      >
        <FaUserTimes className="text-red-500 text-3xl" />
        <div className="flex flex-col gap-1">
          <span className="font-semibold">Dar de baja</span>
          <span className="text-xs text-gray-500">Gestiona la baja de la matrícula</span>
        </div>
      </Link>
    </div>
  );
}
