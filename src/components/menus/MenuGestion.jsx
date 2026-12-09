import { Link, useNavigate } from "react-router-dom";
import { useGestionAuth } from "../GestionAuth";
import capLogo from "../../assets/cap-logo.png";
import {
  FaUserEdit,
  FaClipboardList,
  FaUserCheck,
  FaMoneyBillWave,
  FaThLarge,
  FaChartPie,
  FaCog,
  FaClock,
  FaBirthdayCake,
  FaBell,
  FaCalendarAlt,
  FaFileInvoiceDollar,
  FaKey,
  FaSignOutAlt,
  FaWhatsapp
  ,FaSun
} from "react-icons/fa";

export default function MenuGestion() {
  const navigate = useNavigate();
  const { salir } = useGestionAuth();

  const cerrarSesion = async () => {
    await salir();
    navigate("/acceso-gestion", { replace: true });
  };

  return (
    <div className="max-w-4xl mx-auto mt-8">
      <div className="flex items-center justify-between gap-4 mb-6">
        <h1 className="text-2xl font-bold">Menú de Gestión</h1>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            to="/seguridad-gestion"
            aria-label="Cambiar contraseña"
            title="Cambiar contraseña"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-orange-300 bg-white text-orange-700 shadow-sm transition hover:bg-orange-50"
          >
            <FaKey />
          </Link>
          <button
            type="button"
            onClick={cerrarSesion}
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-gray-300 bg-white text-gray-700 shadow-sm transition hover:bg-gray-50"
          >
            <FaSignOutAlt />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        {/* ✅ Formularios de Inscripción */}
        <Link
          to="/formularios-inscripcion"
          className="bg-white rounded-xl border-l-8 border-green-500 p-5 shadow-md hover:shadow-xl hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <FaUserEdit className="text-green-500 text-3xl" />
          <div>
            <span className="block font-semibold text-lg">Formularios de Inscripción</span>
            <span className="block text-sm text-gray-500">Vista previa y carga administrativa</span>
          </div>
        </Link>

        {/* ✅ Ficha Alumno */}
        <Link
          to="/alumnos-menu"
          className="bg-white rounded-xl border-l-8 border-blue-500 p-5 shadow-md hover:shadow-xl hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <FaClipboardList className="text-blue-500 text-3xl" />
          <span className="font-semibold text-lg">Alumnos</span>
        </Link>

        {/* ✅ Asistencia */}
        <Link
          to="/asistencia-menu"
          className="bg-white rounded-xl border-l-8 border-red-500 p-5 shadow-md hover:shadow-xl hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <FaUserCheck className="text-red-500 text-3xl" />
          <span className="font-semibold text-lg">Asistencia</span>
        </Link>

        {/* ✅ Pagos */}
        <Link
          to="/pagos-menu"
          className="bg-white rounded-xl border-l-8 border-yellow-500 p-5 shadow-md hover:shadow-xl hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <FaMoneyBillWave className="text-yellow-500 text-3xl" />
          <span className="font-semibold text-lg">Pagos</span>
        </Link>

        <Link
          to="/facturacion?from=menu-gestion"
          className="bg-white rounded-xl border-l-8 border-emerald-500 p-5 shadow-md hover:shadow-xl hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <FaFileInvoiceDollar className="text-emerald-500 text-3xl" />
          <span className="font-semibold text-lg">Facturación</span>
        </Link>

        <Link
          to="/grilla-turnos"
          className="bg-white rounded-xl border-l-8 border-purple-500 p-5 shadow-md hover:shadow-xl hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <FaThLarge className="text-purple-500 text-3xl" />
          <span className="font-semibold text-lg">Grilla Completa</span>
        </Link>

        <Link
          to="/menu-resumen"
          className="bg-white rounded-xl border-l-8 border-indigo-500 p-5 shadow-md hover:shadow-xl hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <FaChartPie className="text-indigo-500 text-3xl" />
          <span className="font-semibold text-lg">Resúmenes & Gastos</span>
        </Link>

        <Link
          to="/gestor-ciclos"
          className="bg-white rounded-xl border-l-8 border-purple-500 shadow-sm hover:shadow-md p-4 hover:-translate-y-0.5 hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <FaClipboardList className="text-purple-500 text-3xl" />
          <span className="font-semibold text-lg">Gestor de Ciclos</span>
        </Link>

        
        <Link
          to="/gestion-cursos"
          className="bg-white rounded-xl border-l-8 border-purple-400 p-4 shadow hover:shadow-lg hover:-translate-y-1 hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <FaCog className="text-purple-500 text-3xl" />
          <span className="font-semibold text-lg">Gestión de cursos</span>
        </Link>

        <Link
          to="/gestor-turnos"
          className="bg-white rounded-xl border-l-8 border-indigo-500 p-4 shadow-md hover:shadow-xl hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <FaClock className="text-indigo-500 text-3xl" />
          <span className="font-semibold text-lg">Gestor de Turnos</span>
        </Link>

        <Link
          to="/gestor-feriados"
          className="bg-white rounded-xl border-l-8 border-teal-500 p-4 shadow-md hover:shadow-xl hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <FaCalendarAlt className="text-teal-600 text-3xl" />
          <span className="font-semibold text-lg">Gestor de Feriados</span>
        </Link>

        <Link
          to="/cumples-menu"
          className="bg-white rounded-xl border-l-8 border-pink-500 p-4 shadow-md hover:shadow-xl hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <FaBirthdayCake className="text-pink-500 text-3xl" />
          <span className="font-semibold text-lg">Festeja tu cumple</span>
        </Link>

        <Link
          to="/notificaciones"
          className="bg-white rounded-xl border-l-8 border-orange-400 p-4 shadow-md hover:shadow-xl hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <FaBell className="text-orange-500 text-3xl" />
          <span className="font-semibold text-lg">Notificaciones</span>
        </Link>

        <Link
          to="/whatsapp-centro"
          className="bg-white rounded-xl border-l-8 border-green-500 p-4 shadow-md hover:shadow-xl hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <FaWhatsapp className="text-green-600 text-3xl" />
          <div>
            <span className="block font-semibold text-lg">Centro de WhatsApp</span>
            <span className="block text-sm text-gray-500">Bandeja y simulador del bot</span>
          </div>
        </Link>

        <Link
          to="/colonia-gestion"
          className="bg-white rounded-xl border-l-8 border-cyan-500 p-4 shadow-md hover:shadow-xl hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <FaSun className="text-cyan-600 text-3xl" />
          <div>
            <span className="block font-semibold text-lg">Colonia Tecnológica</span>
            <span className="block text-sm text-gray-500">Inscripciones, encuesta y resultados 2027</span>
          </div>
        </Link>

        <Link
          to="/cap"
          className="bg-white rounded-xl border-l-8 border-red-600 p-4 shadow-md hover:shadow-xl hover:scale-105 transition-all duration-300 flex items-center gap-4"
        >
          <img src={capLogo} alt="Logo del Club Atlético Provincial" className="h-12 w-12 rounded-full object-contain" />
          <div>
            <span className="block font-semibold text-lg">CAP</span>
            <span className="block text-sm text-gray-500">Club Atlético Provincial</span>
          </div>
        </Link>


      </div>
    </div>
  );
}
