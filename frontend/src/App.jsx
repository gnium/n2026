import { useCallback, useEffect, useRef, useState } from "react";
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from "react-router-dom";
import { encId } from "./hashid.js";
import DropZone from "./components/DropZone.jsx";
import Pipeline from "./components/Pipeline.jsx";
import ChatLog from "./components/ChatLog.jsx";
import ResultPanel from "./components/ResultPanel.jsx";
import Configurador from "./components/Configurador.jsx";
import Acceso from "./components/Acceso.jsx";
import Configuracion from "./components/Configuracion.jsx";
import ConfigNer from "./components/ConfigNer.jsx";
import Consumo from "./components/Consumo.jsx";
import Suscripcion from "./components/Suscripcion.jsx";
import BajaCuenta from "./components/BajaCuenta.jsx";
import PlanesFacturacion from "./components/PlanesFacturacion.jsx";
import Protocolo from "./components/Protocolo.jsx";
import SesionesGuardadasPicker from "./components/SesionesGuardadasPicker.jsx";
import Agenda from "./components/Agenda.jsx";
import Notas from "./components/Notas.jsx";
import BibliotecaModelos from "./components/BibliotecaModelos.jsx";
import Clientes from "./components/Clientes.jsx";
import Expedientes from "./components/Expedientes.jsx";
import Caja from "./components/Caja.jsx";
import Comprobantes from "./components/Comprobantes.jsx";
import Uif from "./components/Uif.jsx";
import Custodia from "./components/Custodia.jsx";
import Ddjj from "./components/Ddjj.jsx";
import Certificaciones from "./components/Certificaciones.jsx";
import Verificacion from "./components/Verificacion.jsx";
import ParametrosUif from "./components/ParametrosUif.jsx";
import Equipo from "./components/Equipo.jsx";
import Integraciones from "./components/Integraciones.jsx";
import Novedades from "./components/Novedades.jsx";
import AdminDashboard from "./components/admin/AdminDashboard.jsx";
import AdminInvitations from "./components/admin/AdminInvitations.jsx";
import AdminAccounts from "./components/admin/AdminAccounts.jsx";
import AdminTickets from "./components/admin/AdminTickets.jsx";
import Consultas from "./components/Consultas.jsx";
import Beta from "./components/Beta.jsx";
import Ayuda from "./components/Ayuda.jsx";
import Landing from "./components/Landing.jsx";
import TemaToggle from "./components/TemaToggle.jsx";
import Icono from "./components/Iconos.jsx";
import { CampanaNotificaciones } from "./components/Notificaciones.jsx";
import ConfigGoogle from "./components/ConfigGoogle.jsx";
import { api } from "./api.js";

const BIENVENIDA = {
  autor: "asistente",
  ts: Date.now(),
  texto: "Hola. Arrastre el documento base (borrador, antecedentes o título) en formato .doc o .docx. Después me indica si quiere la escritura, el estudio de títulos o ambos, y puede darme instrucciones. Los datos de las partes se ocultan antes de analizarlos y nunca se guardan.",
};

const NAV = [
  {
    titulo: "Trabajo",
    soloEscribanias: true,
    items: [
      { clave: "principal", texto: "Redactar", icono: "pluma", ruta: "/", modulo: "minutas" },
      { clave: "expedientes", texto: "Expedientes", icono: "carpeta", ruta: "/cases", modulo: "expedientes" },
      { clave: "clientes", texto: "Clientes", icono: "personas", ruta: "/clients", modulo: "clientes" },
      { clave: "custodia", texto: "Custodia", icono: "escudo", ruta: "/custody", modulo: "clientes" },
      { clave: "caja", texto: "Caja", icono: "caja", rolMinimo: "escribano", ruta: "/cash", modulo: "caja" },
      { clave: "comprobantes", texto: "Comprobantes", icono: "factura", rolMinimo: "escribano", ruta: "/invoices", modulo: "comprobantes" },
      { clave: "ddjj", texto: "DDJJ", icono: "recibo", rolMinimo: "escribano", ruta: "/ddjj" },
      { clave: "uif", texto: "UIF", icono: "escudo", rolMinimo: "escribano", ruta: "/uif", modulo: "uif" },
      { clave: "agenda", texto: "Agenda", icono: "calendario", ruta: "/calendar", modulo: "agenda" },
      { clave: "notas", texto: "Notas", icono: "nota", ruta: "/notes", modulo: "notas" },
      { clave: "biblioteca", texto: "Biblioteca de modelos", icono: "biblioteca", ruta: "/templates", modulo: "biblioteca" },
      { clave: "protocolo", texto: "Índice de protocolo", icono: "protocolo", rolMinimo: "escribano", ruta: "/protocol", modulo: "protocolo" },
      { clave: "certificaciones", texto: "Certificaciones", icono: "firma", rolMinimo: "escribano", ruta: "/certifications", modulo: "protocolo" },
    ],
  },
  {
    titulo: "Cuenta",
    soloEscribanias: true,
    items: [
      { clave: "equipo", texto: "Mi Escribanía", icono: "edificio", ruta: "/team" },
      { clave: "integraciones", texto: "Integraciones", icono: "nube", ruta: "/integrations" },
      { clave: "consumo", texto: "Consumo de IA", icono: "grafico", ruta: "/usage" },
      { clave: "suscripcion", texto: "Suscripción", icono: "tarjeta", ruta: "/subscription" },
      { clave: "consultas", texto: "Soporte", icono: "chat", ruta: "/support" },
      { clave: "beta", texto: "BETA", icono: "probeta", ruta: "/beta" },
    ],
  },
  {
    titulo: "Administración",
    soloAdmin: true,
    items: [
      { clave: "soporte", texto: "Panel general", icono: "capas", ruta: "/admin" },
      { clave: "configuracion", texto: "Configuración", icono: "ajustes", ruta: "/admin/config" },
    ],
  },
];
// Map from old clave to route path — used by components that still pass claves (e.g. Novedades).
const RUTA = Object.fromEntries(NAV.flatMap((g) => g.items).map((i) => [i.clave, i.ruta]));
// Roles del equipo: el personal administrativo no ve protocolo, caja, comprobantes ni UIF.
const RANGO_ROL = { empleado: 1, escribano: 2, titular: 3 };
const puedeVer = (usuario, rolMinimo) => !rolMinimo || (RANGO_ROL[usuario?.rol] || RANGO_ROL.escribano) >= RANGO_ROL[rolMinimo];
const tieneModulo = (usuario, modulo) => !modulo || !usuario.modulos || usuario.modulos.includes(modulo);
const JURISDICCION_CON_DDJJ = new Set(["salta"]);

/** One-column layout wrapper for simple screens. */
function SimpleWrap({ title, children }) {
  return (
    <div className="principal una-columna">
      <section className="columna" aria-label={title}>{children}</section>
    </div>
  );
}

/** Derive the topbar title from the current pathname. */
function tituloDesdeRuta(pathname) {
  if (pathname === "/") return "Redactar";
  if (pathname === "/help") return "Ayuda";
  if (pathname.startsWith("/admin/config")) return "Configuración";
  if (pathname.startsWith("/admin")) return "Panel general";
  const items = NAV.flatMap((g) => g.items);
  const match = items.find((i) => i.ruta !== "/" && (pathname === i.ruta || pathname.startsWith(i.ruta + "/")));
  return match?.texto || "Redactar";
}

/** Is this nav item the active one given the current pathname? */
function esNavActivo(ruta, pathname) {
  if (ruta === "/") return pathname === "/";
  if (ruta === "/admin") return pathname.startsWith("/admin") && !pathname.startsWith("/admin/config");
  return pathname === ruta || pathname.startsWith(ruta + "/");
}

export default function App() {
  return (
    <BrowserRouter>
      <AppInner />
    </BrowserRouter>
  );
}

function AppInner() {
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const [salud, setSalud] = useState(null);
  const [usuario, setUsuario] = useState(undefined); // undefined = verificando, null = sin sesion
  const recargarSalud = () => api.salud().then(setSalud).catch(() => setSalud({ ok: false }));
  const sondeo = useRef(null);
  const [sesionId, setSesionId] = useState(null);
  const [estado, setEstado] = useState("inicio"); // inicio | configurando | subiendo | en_curso | completada | fallida
  const [archivoElegido, setArchivoElegido] = useState(null);
  const [modoInicial, setModoInicial] = useState("escritura");
  const [modoSesion, setModoSesion] = useState("completo");
  const [skills, setSkills] = useState([]);
  const [mensajes, setMensajes] = useState([BIENVENIDA]);
  const [resultados, setResultados] = useState(null);
  const [numeroIteracion, setNumeroIteracion] = useState(1);
  const [errorGeneral, setErrorGeneral] = useState(null);
  const [invitacion, setInvitacion] = useState(() => new URLSearchParams(window.location.search).get("invitacion"));
  // ?alta=<token>: invitacion de la plataforma para dar de alta una escribania nueva.
  const [alta] = useState(() => new URLSearchParams(window.location.search).get("alta"));
  const [avisoGoogle] = useState(() => new URLSearchParams(window.location.search).get("google"));
  const [consultasSinLeer, setConsultasSinLeer] = useState(0);
  const [ddijPendientes, setDdijPendientes] = useState(0);
  const cerrarSSE = useRef(null);
  const sesionIdRef = useRef(null);

  useEffect(() => {
    api.salud().then(setSalud).catch(() => setSalud({ ok: false }));
    api.yo().then((r) => { setUsuario(r.usuario); window.__doyfe_jurisdiccion = r.usuario?.jurisdiccion || null; window.__doyfe_condicion_fiscal = r.usuario?.condicionFiscal || null; api.consultasSinLeer().then((c) => setConsultasSinLeer(c.sinLeer)).catch(() => {}); if (JURISDICCION_CON_DDJJ.has(r.usuario?.jurisdiccion)) api.ddijPendientes().then((c) => setDdijPendientes(c.total)).catch(() => {}); }).catch(() => setUsuario(null));
    return () => {
      cerrarSSE.current?.();
      clearInterval(sondeo.current);
    };
  }, []);

  // Vuelta de Google: el backend redirige a /?google=<resultado>.
  useEffect(() => {
    if (!avisoGoogle || !usuario) return;
    window.history.replaceState({}, "", window.location.pathname);
    navigate("/integrations", { replace: true });
  }, [avisoGoogle, usuario, navigate]);

  // El alta de plataforma ya se consumio al crear la cuenta: se saca el token de la URL.
  useEffect(() => {
    if (alta && usuario) window.history.replaceState({}, "", window.location.pathname);
  }, [alta, usuario]);

  // Invitacion a un equipo: el enlace del correo abre la app con ?invitacion=<token>.
  useEffect(() => {
    if (!invitacion || !usuario) return;
    const limpiarUrl = () => window.history.replaceState({}, "", window.location.pathname);
    api
      .equipoAceptarInvitacion(invitacion)
      .then(async () => {
        limpiarUrl();
        setInvitacion(null);
        const r = await api.yo();
        setUsuario(r.usuario);
        window.__doyfe_jurisdiccion = r.usuario?.jurisdiccion || null;
        window.__doyfe_condicion_fiscal = r.usuario?.condicionFiscal || null;
        navigate("/team");
      })
      .catch((e) => {
        limpiarUrl();
        setInvitacion(null);
        setErrorGeneral(e.message);
      });
  }, [invitacion, usuario, navigate]);

  // Backward-compatible helper: components like Novedades still pass claves.
  const irA = useCallback((clave) => navigate(RUTA[clave] || "/"), [navigate]);
  const abrirExpediente = useCallback((id) => {
    navigate(`/cases/${encId(id)}`);
  }, [navigate]);

  const salir = async () => {
    await api.logout().catch(() => {});
    cerrarSSE.current?.();
    clearInterval(sondeo.current);
    setUsuario(null);
    window.__doyfe_jurisdiccion = null;
    window.__doyfe_condicion_fiscal = null;
  };

  const agregarMensaje = useCallback((m) => setMensajes((prev) => [...prev, { ts: Date.now(), ...m }]), []);

  const procesarEvento = useCallback(
    (ev) => {
      if (ev.tipo === "mensaje") agregarMensaje({ autor: "asistente", texto: ev.texto, nivel: ev.nivel, ts: ev.ts });
      else if (ev.tipo === "skill") setSkills((prev) => prev.map((s) => (s.clave === ev.skill.clave ? ev.skill : s)));
      else if (ev.tipo === "estado") {
        if (ev.skills) setSkills(ev.skills);
        if (ev.estado === "fallida") {
          setEstado("fallida");
          setErrorGeneral(ev.error);
          agregarMensaje({ autor: "asistente", nivel: "error", texto: `El proceso se detuvo: ${ev.error?.mensaje || "error desconocido"}` });
        } else if (ev.estado === "completada") setEstado("completada");
      } else if (ev.tipo === "fin") {
        clearInterval(sondeo.current);
        if (ev.estado !== "completada") return;
        api.estadoSesion(sesionIdRef.current).then((s) => { setResultados(s.resultados); setNumeroIteracion(s.numeroIteracion || 1); }).catch(() => {});
      }
    },
    [agregarMensaje],
  );

  const onArchivo = (archivo) => {
    setArchivoElegido(archivo);
    setModoInicial("escritura");
    setErrorGeneral(null);
    setEstado("configurando");
  };

  const onSinDocumento = () => {
    setArchivoElegido(null);
    setModoInicial("escritura");
    setErrorGeneral(null);
    setEstado("configurando");
  };

  const NOMBRE_MODO = { escritura: "redactar la escritura", estudio_titulos: "estudio de títulos", completo: "análisis completo", certificacion_firmas: "certificación de firmas" };

  const onProcesar = async ({ archivo, modo, antecedentes, instrucciones, modelo, modeloBibliotecaId, datos, clienteIds = [] }) => {
    setEstado("subiendo");
    setErrorGeneral(null);
    setResultados(null);
    setNumeroIteracion(1);
    setSkills([]);
    setModoSesion(modo);
    const resumenAntecedentes = !archivo && antecedentes ? (antecedentes.length > 140 ? antecedentes.slice(0, 140) + "…" : antecedentes) : null;
    agregarMensaje({ autor: "usuario", texto: `${archivo ? archivo.name : resumenAntecedentes ? "Antecedentes escritos: " + resumenAntecedentes : "Sin documento"}${modelo ? " + modelo " + modelo.name : ""} · ${NOMBRE_MODO[modo]}${datos ? " (" + (datos.modalidad === "representacion" ? "con representación" : "a título personal") + ")" : ""}${instrucciones ? "\n" + instrucciones : ""}` });
    try {
      const r = await api.subirDocumento({ archivo, modo, antecedentes, instrucciones, modelo, modeloBibliotecaId, datos, clienteIds });
      setSesionId(r.sesionId);
      sesionIdRef.current = r.sesionId;
      setEstado("en_curso");
      escuchar(r.sesionId);
    } catch (e) {
      setEstado("fallida");
      setErrorGeneral({ codigo: e.codigo, mensaje: e.message });
      agregarMensaje({ autor: "asistente", nivel: "error", texto: `No pude procesar el archivo: ${e.message}` });
    }
  };

  const iterar = async (feedback) => {
    if (!sesionId) return;
    setErrorGeneral(null);
    try {
      const r = await api.iterar(sesionId, feedback);
      agregarMensaje({ autor: "usuario", texto: feedback ? `Pedido de mejora: ${feedback}` : "Generar otra versión" });
      setNumeroIteracion(r.numeroIteracion || numeroIteracion + 1);
      setEstado("en_curso");
      escuchar(sesionId);
    } catch (e) {
      setErrorGeneral({ codigo: e.codigo, mensaje: e.message });
      if (e.codigo === "SESION_INEXISTENTE" || e.codigo === "SESION_SIN_DATOS") {
        setSesionId(null);
        sesionIdRef.current = null;
        agregarMensaje({ autor: "asistente", nivel: "error", texto: "La sesión ya no está disponible: vuelva a cargar el documento." });
      }
    }
  };

  const reintentar = async () => {
    if (!sesionId) return;
    setErrorGeneral(null);
    setEstado("en_curso");
    try {
      await api.reintentar(sesionId);
      escuchar(sesionId);
    } catch (e) {
      setEstado("fallida");
      setErrorGeneral({ codigo: e.codigo, mensaje: e.message });
      if (e.codigo === "SESION_INEXISTENTE" || e.codigo === "SESION_SIN_DATOS") {
        setSesionId(null);
        sesionIdRef.current = null;
        agregarMensaje({ autor: "asistente", nivel: "error", texto: "La sesión ya no está disponible: vuelva a cargar el documento." });
      }
    }
  };

  const escuchar = (id) => {
    cerrarSSE.current?.();
    clearInterval(sondeo.current);
    const sondear = async () => {
      try {
        const s = await api.estadoSesion(id);
        setSkills(s.skills);
        if (s.estado === "completada") {
          clearInterval(sondeo.current);
          setEstado("completada");
          setResultados(s.resultados);
          setNumeroIteracion(s.numeroIteracion || 1);
        } else if (s.estado === "fallida") {
          clearInterval(sondeo.current);
          setEstado("fallida");
          setErrorGeneral(s.error);
        }
      } catch (e) {
        if (e.codigo === "SESION_INEXISTENTE" || e.codigo === "NO_AUTENTICADO") clearInterval(sondeo.current);
      }
    };
    cerrarSSE.current = api.escucharEventos(id, procesarEvento, () => {
      // Si el SSE no esta disponible (por ejemplo detras de un proxy que no lo soporta), seguimos por sondeo.
      clearInterval(sondeo.current);
      sondeo.current = setInterval(sondear, 3000);
      sondear();
    });
  };

  const reiniciar = async () => {
    cerrarSSE.current?.();
    clearInterval(sondeo.current);
    if (sesionId) await api.cerrarSesion(sesionId).catch(() => {});
    setSesionId(null);
    sesionIdRef.current = null;
    setArchivoElegido(null);
    setEstado("inicio");
    setSkills([]);
    setResultados(null);
    setNumeroIteracion(1);
    setErrorGeneral(null);
    setMensajes([{ ...BIENVENIDA, ts: Date.now() }]);
  };

  const onDescargado = () => {
    agregarMensaje({ autor: "asistente", nivel: "ok", texto: "Documento descargado. La sesión fue cerrada y los datos borrados de la memoria del servidor." });
    setSesionId(null);
    sesionIdRef.current = null;
    setEstado("inicio");
  };

  const guardarSesionActual = async () => {
    if (!sesionId) return;
    try {
      await api.guardarSesion(sesionId);
      agregarMensaje({ autor: "asistente", nivel: "ok", texto: "Sesión guardada. Podrá reanudarla desde \"Reanudar sesión guardada\", en la pantalla de inicio." });
      setSesionId(null);
      sesionIdRef.current = null;
      setEstado("inicio");
    } catch (e) {
      setErrorGeneral({ codigo: e.codigo, mensaje: e.message });
    }
  };

  const reanudarGuardada = async (id) => {
    try {
      const s = await api.reanudarSesionGuardada(id);
      setSesionId(s.id);
      sesionIdRef.current = s.id;
      setModoSesion(s.modo);
      setSkills(s.skills || []);
      setResultados(s.resultados);
      setNumeroIteracion(s.numeroIteracion || 1);
      setErrorGeneral(s.estado === "fallida" ? s.error : null);
      setEstado(s.estado);
      agregarMensaje({ autor: "asistente", nivel: "ok", texto: "Sesión reanudada." });
    } catch (e) {
      agregarMensaje({ autor: "asistente", nivel: "error", texto: `No se pudo reanudar la sesión: ${e.message}` });
    }
  };

  const ocupado = estado === "subiendo" || estado === "en_curso";

  if (usuario === undefined) return <div className="cargando">Cargando…</div>;

  if (pathname.startsWith("/verify/")) {
    return (
      <Routes>
        <Route path="/verify/:code" element={<Verificacion />} />
      </Routes>
    );
  }

  if (!usuario) {
    if (pathname === "/login" || invitacion || alta) {
      return <Acceso onIngreso={(u) => { setUsuario(u); window.__doyfe_jurisdiccion = u?.jurisdiccion || null; window.__doyfe_condicion_fiscal = u?.condicionFiscal || null; }} invitacion={invitacion} alta={alta} />;
    }
    return <Landing onIrAcceso={() => navigate("/login")} />;
  }

  const estadoIA = !salud ? "" : !salud.ok ? "error" : salud.modo === "simulado" ? "alerta" : "ok";
  const textoIA = salud === null ? "Conectando…" : !salud.ok ? "Servidor no disponible" : salud.modo === "real" ? "Claude conectado" : salud.modo === "gemini" ? `Gemini · ${salud.modelo}` : salud.modo === "local" ? `IA local · ${salud.modelo}` : "Sin IA configurada";
  const textoIAEscribano = salud === null ? "Conectando…" : !salud.ok ? "Servidor no disponible" : salud.modo === "simulado" ? "IA no disponible" : "IA conectada";

  return (
    <div className="shell">
      <aside className="sidebar">
        <a className="sidebar-marca" href={usuario.esAdmin ? "/admin" : "/"} onClick={(e) => { e.preventDefault(); navigate(usuario.esAdmin ? "/admin" : "/"); }}>
          <img className="marca-sello" src="/favicon.svg" width="34" height="34" alt="" />
          <span>
            <strong>Doy Fe</strong>
            <small>{usuario.esAdmin ? "Gestión de plataforma" : "IA para escribanías"}</small>
          </span>
        </a>
        <nav aria-label="Secciones">
          {NAV.filter((g) => (!g.soloAdmin || usuario.esAdmin) && (!g.soloEscribanias || !usuario.esAdmin))
            .map((g) => ({ ...g, items: g.items.filter((i) => puedeVer(usuario, i.rolMinimo) && tieneModulo(usuario, i.modulo) && (i.clave !== "ddjj" || JURISDICCION_CON_DDJJ.has(usuario.jurisdiccion))) }))
            .filter((g) => g.items.length)
            .map((g) => (
            <div className="nav-grupo" key={g.titulo}>
              <div className="nav-titulo">{g.titulo}</div>
              {g.items.map((i) => (
                <button key={i.clave} type="button" className={`nav-item ${esNavActivo(i.ruta, pathname) ? "activo" : ""}`} aria-current={esNavActivo(i.ruta, pathname) ? "page" : undefined} aria-label={i.texto} onClick={() => { navigate(i.ruta); if (i.clave === "consultas") setConsultasSinLeer(0); }} title={i.texto}>
                  <Icono nombre={i.icono} tamano={18} />
                  <span>{i.texto}{i.clave === "consultas" && consultasSinLeer > 0 && <span className="nav-badge">{consultasSinLeer}</span>}{i.clave === "ddjj" && ddijPendientes > 0 && <span className="nav-badge">{ddijPendientes}</span>}</span>
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-pie">
          <button type="button" className={`nav-item ${pathname === "/help" ? "activo" : ""}`} onClick={() => navigate("/help")} title="Ayuda">
            <Icono nombre="chat" tamano={18} />
            <span>Ayuda</span>
          </button>
          <TemaToggle />
        </div>
      </aside>

      <div className="area">
        <header className="topbar">
          <div className="topbar-titulo">{tituloDesdeRuta(pathname)}</div>
          <div className="topbar-derecha">
            {usuario.esAdmin ? (
              <button type="button" className={`estado-servidor ${estadoIA}`} aria-label={`Estado de la IA: ${textoIA}. Abrir configuración`} title={`${textoIA} · clic para configurar la IA`} onClick={() => navigate("/admin/config")}>
                <span className="estado-servidor-texto">{textoIA}</span>
              </button>
            ) : (
              <div className={`estado-servidor ${estadoIA}`} role="status" aria-label={`Estado de la IA: ${textoIAEscribano}`} title={textoIAEscribano}>
                <span className="estado-servidor-texto">{textoIAEscribano}</span>
              </div>
            )}
            <CampanaNotificaciones usuario={usuario} />
            <div className="usuario">
              <span title={usuario.email}>{usuario.nombre || usuario.email}</span>
              {usuario.esAdmin && <span className="admin-badge">admin</span>}
              <button type="button" className="boton discreto chico" onClick={salir} title="Cerrar sesión">
                <Icono nombre="salir" tamano={16} /> Salir
              </button>
            </div>
          </div>
        </header>

        <main className="contenido">
          <Routes>
            {usuario.esAdmin ? (
              <>
                {/* --- Admin: redirect root to panel --- */}
                <Route path="/" element={<Navigate to="/admin" replace />} />

                {/* --- Admin panel routes --- */}
                <Route path="/admin" element={<SimpleWrap title="Panel general"><AdminDashboard /></SimpleWrap>} />
                <Route path="/admin/invitations" element={<SimpleWrap title="Panel general"><AdminInvitations /></SimpleWrap>} />
                <Route path="/admin/accounts" element={<SimpleWrap title="Panel general"><AdminAccounts /></SimpleWrap>} />
                <Route path="/admin/accounts/:id" element={<SimpleWrap title="Panel general"><AdminAccounts /></SimpleWrap>} />
                <Route path="/admin/tickets" element={<SimpleWrap title="Panel general"><AdminTickets /></SimpleWrap>} />
                <Route path="/admin/tickets/:id" element={<SimpleWrap title="Panel general"><AdminTickets /></SimpleWrap>} />
                <Route path="/admin/config" element={
                  <div className="principal una-columna">
                    <section className="columna" aria-label="Configuración">
                      <Configuracion onCambio={recargarSalud} />
                      <ConfigGoogle />
                      <ConfigNer />
                      <ParametrosUif />
                      <PlanesFacturacion />
                    </section>
                  </div>
                } />

                {/* --- Help --- */}
                <Route path="/help" element={<SimpleWrap title="Ayuda"><Ayuda esAdmin /></SimpleWrap>} />

                {/* --- Fallback: admin always goes to panel --- */}
                <Route path="*" element={<Navigate to="/admin" replace />} />
              </>
            ) : (
              <>
                {/* --- Main Redactar view (two-column layout) --- */}
                <Route path="/" element={
                  <div className="principal">
                    <section className="columna izquierda" aria-label="Conversación">
                      {estado === "inicio" && <Novedades onIr={irA} onAbrirExpediente={abrirExpediente} />}
                      <ChatLog mensajes={mensajes} />
                      {estado === "inicio" || estado === "fallida" ? (
                        <>
                          <DropZone onArchivo={onArchivo} onSinDocumento={onSinDocumento} deshabilitado={!salud?.ok} />
                          {estado === "inicio" && <SesionesGuardadasPicker onReanudar={reanudarGuardada} />}
                        </>
                      ) : estado === "configurando" ? (
                        <Configurador archivo={archivoElegido} modoInicial={modoInicial} onProcesar={onProcesar} onCancelar={() => { setArchivoElegido(null); setEstado("inicio"); }} deshabilitado={!salud?.ok} />
                      ) : (
                        <div className="acciones-proceso">
                          {estado === "completada" ? null : <p className="nota" role="status">Procesando… puede tardar varios minutos según el tamaño del documento.</p>}
                          <button className="boton" onClick={reiniciar} disabled={estado === "subiendo"}>
                            {ocupado ? "Cancelar y empezar de nuevo" : "Nuevo documento"}
                          </button>
                        </div>
                      )}
                      {errorGeneral && (
                        <p className="alerta error" role="alert">
                          {errorGeneral.mensaje} {errorGeneral.codigo && <small>({errorGeneral.codigo})</small>}
                        </p>
                      )}
                      {estado === "fallida" && sesionId && (
                        <div className="acciones">
                          <button className="boton primario" onClick={reintentar}>Reintentar desde la etapa que falló</button>
                          <button className="boton" onClick={guardarSesionActual}>Guardar y continuar después</button>
                          <small className="ayuda">El documento y las instrucciones siguen en memoria (hasta 30 minutos); no hace falta volver a cargarlos.</small>
                        </div>
                      )}
                    </section>

                    <section className="columna derecha" aria-label="Progreso y resultados">
                      <h2>Etapas del análisis</h2>
                      {skills.length ? <Pipeline skills={skills} /> : <p className="vacio">Las etapas aparecerán aquí al procesar un documento.</p>}
                      {estado === "completada" && resultados && sesionId && (
                        <ResultPanel resultados={resultados} modo={modoSesion} numeroIteracion={numeroIteracion} urlDescarga={api.urlDocumento(sesionId)} sesionId={sesionId} onDescargado={onDescargado} onNuevo={reiniciar} onIterar={iterar} onGuardar={guardarSesionActual} onAbrirExpediente={abrirExpediente} />
                      )}
                    </section>
                  </div>
                } />

                {/* --- Simple screens (one-column) --- */}
                <Route path="/cases/:id?" element={<SimpleWrap title="Expedientes"><Expedientes /></SimpleWrap>} />
                <Route path="/clients/:id?" element={<SimpleWrap title="Clientes"><Clientes onAbrirExpediente={abrirExpediente} /></SimpleWrap>} />
                <Route path="/custody" element={<SimpleWrap title="Custodia"><Custodia /></SimpleWrap>} />
                <Route path="/cash" element={<SimpleWrap title="Caja"><Caja /></SimpleWrap>} />
                <Route path="/invoices" element={<SimpleWrap title="Comprobantes"><Comprobantes /></SimpleWrap>} />
                <Route path="/uif" element={<SimpleWrap title="UIF"><Uif onAbrirExpediente={abrirExpediente} esAdmin={usuario.esAdmin} /></SimpleWrap>} />
                <Route path="/ddjj" element={<SimpleWrap title="DDJJ"><Ddjj onActualizar={() => api.ddijPendientes().then((c) => setDdijPendientes(c.total)).catch(() => {})} /></SimpleWrap>} />
                <Route path="/calendar" element={<SimpleWrap title="Agenda"><Agenda /></SimpleWrap>} />
                <Route path="/notes" element={<SimpleWrap title="Notas"><Notas /></SimpleWrap>} />
                <Route path="/templates" element={<SimpleWrap title="Biblioteca de modelos"><BibliotecaModelos /></SimpleWrap>} />
                <Route path="/protocol" element={<SimpleWrap title="Índice de protocolo"><Protocolo /></SimpleWrap>} />
                <Route path="/certifications" element={<SimpleWrap title="Certificaciones"><Certificaciones /></SimpleWrap>} />
                <Route path="/team" element={<SimpleWrap title="Mi Escribanía"><Equipo usuario={usuario} /></SimpleWrap>} />
                <Route path="/integrations" element={<SimpleWrap title="Integraciones"><Integraciones usuario={usuario} aviso={avisoGoogle} /></SimpleWrap>} />
                <Route path="/usage" element={<SimpleWrap title="Consumo de IA"><Consumo esAdmin={usuario.esAdmin} /></SimpleWrap>} />
                <Route path="/subscription" element={<SimpleWrap title="Suscripción"><Suscripcion /><BajaCuenta usuario={usuario} /></SimpleWrap>} />
                <Route path="/support" element={<SimpleWrap title="Soporte"><Consultas /></SimpleWrap>} />
                <Route path="/beta" element={<SimpleWrap title="BETA"><Beta /></SimpleWrap>} />

                {/* --- Help --- */}
                <Route path="/help" element={<SimpleWrap title="Ayuda"><Ayuda /></SimpleWrap>} />

                {/* --- Legacy path redirect --- */}
                <Route path="/suscripcion" element={<Navigate to="/subscription" replace />} />

                {/* --- Fallback --- */}
                <Route path="*" element={<Navigate to="/" replace />} />
              </>
            )}
          </Routes>
        </main>

        <footer className="pie">
          <span>{usuario.esAdmin
            ? "Panel de administración de Doy Fe. Gestión de cuentas, invitaciones, consultas y configuración de la plataforma."
            : "Los nombres, documentos, domicilios y datos catastrales se anonimizan antes del análisis y se conservan solo en la memoria del servidor hasta que descarga el documento o cierra la sesión. Excepciones, siempre a su pedido: el índice de protocolo y \"Guardar y continuar después\" (cifrados); agenda, notas y biblioteca de modelos (sin cifrar)."}</span>
          <span className="pie-legal"><a href="/privacidad.html">Privacidad</a> · <a href="/condiciones.html">Condiciones</a> · <a href="/baja.html">Baja de datos</a> · © {new Date().getFullYear()} Doy Fe · Cumbre Tech S.R.L.</span>
        </footer>
      </div>
    </div>
  );
}
