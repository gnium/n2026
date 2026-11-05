import { useEffect, useState } from "react";
import { api } from "../api.js";
import Icono from "./Iconos.jsx";

const TIPOS = [
  { valor: "bug", texto: "Encontré un error", etiqueta: "error" },
  { valor: "pedido", texto: "Quiero pedir algo", etiqueta: "pedido" },
];
const NOMBRE_TIPO = Object.fromEntries(TIPOS.map((t) => [t.valor, t.etiqueta]));
const NOMBRE_ESTADO = { nuevo: "recibido", en_curso: "en curso", resuelto: "resuelto", descartado: "descartado" };
const COLOR_ESTADO = { nuevo: "", en_curso: "", resuelto: "ok", descartado: "riesgo-alto" };
const VACIO = { tipo: "bug", titulo: "", descripcion: "" };
const cuando = (v) => (v ? new Date(v).toLocaleString("es-AR", { day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" }) : "");

export default function Beta() {
  const [lista, setLista] = useState(null);
  const [form, setForm] = useState(VACIO);
  const [abierto, setAbierto] = useState(null);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const cargar = async () => {
    try {
      setLista(await api.betaListar());
    } catch (e) {
      setError(e.message);
      setLista([]);
    }
  };
  useEffect(() => { cargar(); }, []);

  const enviar = async (e) => {
    e.preventDefault();
    setOcupado(true);
    setError(null);
    setAviso("");
    try {
      await api.betaCrear(form);
      setAviso(form.tipo === "bug" ? "Gracias. Recibimos el error y lo vamos a revisar." : "Gracias. Recibimos el pedido.");
      setForm({ ...VACIO, tipo: form.tipo });
      await cargar();
    } catch (err) {
      setError(err.message);
    } finally {
      setOcupado(false);
    }
  };

  const esBug = form.tipo === "bug";

  return (
    <div className="equipo">
      <div className="resultados-cabecera">
        <h2>BETA</h2>
      </div>
      <p className="nota">
        Doy Fe está en beta. Si algo no funciona como espera, o le falta una función para su trabajo diario, cuéntenos acá: lo leemos todo.
        No incluya datos de clientes ni de expedientes.
      </p>

      {error && <p className="alerta error" role="alert">{error}</p>}
      {aviso && <p className="alerta ok" role="status">{aviso}</p>}

      <form className="bloque cert-form" onSubmit={enviar}>
        <div className="segmentado" role="radiogroup" aria-label="Tipo de reporte">
          {TIPOS.map((t) => (
            <button key={t.valor} type="button" role="radio" aria-checked={form.tipo === t.valor} className={form.tipo === t.valor ? "activo" : ""} onClick={() => setForm({ ...form, tipo: t.valor })}>
              {t.texto}
            </button>
          ))}
        </div>
        <label>
          Título
          <input
            type="text" required maxLength={200} value={form.titulo}
            onChange={(e) => setForm({ ...form, titulo: e.target.value })}
            placeholder={esBug ? "Ej.: No se descarga el Word de la certificación" : "Ej.: Poder filtrar la agenda por escribano"}
          />
        </label>
        <label>
          {esBug ? "¿Qué pasó?" : "¿Qué necesita?"}
          <textarea
            required rows={5} maxLength={4000} value={form.descripcion}
            onChange={(e) => setForm({ ...form, descripcion: e.target.value })}
            placeholder={esBug ? "Qué estaba haciendo, qué esperaba que pasara y qué pasó en cambio" : "Qué le gustaría poder hacer y para qué lo usaría"}
          />
        </label>
        <div className="acciones">
          <button type="submit" className="boton primario" disabled={ocupado}>
            <Icono nombre={esBug ? "alerta" : "mas"} tamano={16} /> {ocupado ? "Enviando..." : esBug ? "Reportar error" : "Enviar pedido"}
          </button>
        </div>
      </form>

      <h3>Mis reportes</h3>
      {!lista ? (
        <p className="vacio" role="status">Cargando...</p>
      ) : lista.length === 0 ? (
        <p className="vacio">Todavía no envió reportes.</p>
      ) : (
        <div className="tabla-scroll">
          <table aria-label="Mis reportes de la beta">
            <thead>
              <tr>
                <th scope="col">Título</th>
                <th scope="col">Tipo</th>
                <th scope="col">Estado</th>
                <th scope="col">Enviado</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((r) => (
                <tr key={r.id}>
                  <th scope="row">
                    <button type="button" className="enlace" aria-expanded={abierto === r.id} onClick={() => setAbierto(abierto === r.id ? null : r.id)}>
                      {r.titulo}
                    </button>
                    {abierto === r.id && <p className="consulta-mensaje-texto">{r.descripcion}</p>}
                  </th>
                  <td><span className={`etiqueta ${r.tipo === "bug" ? "riesgo-alto" : ""}`}>{NOMBRE_TIPO[r.tipo]}</span></td>
                  <td><span className={`etiqueta ${COLOR_ESTADO[r.estado]}`}>{NOMBRE_ESTADO[r.estado]}</span></td>
                  <td>{cuando(r.creadoEn)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
