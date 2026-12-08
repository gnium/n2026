import { useState } from "react";
import { api } from "../api.js";

const fechaLarga = (v) => new Date(`${String(v).slice(0, 10)}T12:00:00`).toLocaleDateString("es-AR", { day: "2-digit", month: "long", year: "numeric" });

/**
 * Baja de la propia cuenta: logica por 30 dias y despues definitiva. El
 * servidor cancela la suscripcion, cierra todas las sesiones y manda por
 * correo el detalle de lo hecho (services/bajaVoluntaria.js).
 */
export default function BajaCuenta({ usuario }) {
  const [abierto, setAbierto] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmacion, setConfirmacion] = useState("");
  const [error, setError] = useState(null);
  const [enviando, setEnviando] = useState(false);
  const [hecho, setHecho] = useState(null);
  if (!usuario || usuario.esAdmin) return null;
  const coincide = confirmacion.trim().toLowerCase() === usuario.email.toLowerCase();
  const esTitular = usuario.rol === "titular" && usuario.equipo;

  const enviar = async (e) => {
    e.preventDefault();
    if (!window.confirm("La cuenta se desactiva ahora y se cierra la sesión en todos sus dispositivos. A los 30 días se eliminan todos sus datos y no se pueden recuperar. ¿Confirma la baja?")) return;
    setError(null);
    setEnviando(true);
    try {
      setHecho(await api.bajaCuenta(password, confirmacion.trim()));
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  if (hecho) {
    return (
      <section className="tarjeta" style={{ marginTop: "var(--s8)" }}>
        <h3>Baja registrada</h3>
        <p className="alerta ok" role="status">
          La cuenta quedó desactivada. Sus datos se eliminan de forma definitiva el {fechaLarga(hecho.bajaDefinitivaEn)}. Le enviamos por correo el detalle de lo que hicimos y cómo revertirlo antes de esa fecha.
        </p>
        <button type="button" className="boton primario" onClick={() => window.location.assign("/")}>Salir</button>
      </section>
    );
  }

  return (
    <section style={{ marginTop: "var(--s8)", borderTop: "1px solid var(--border)", paddingTop: "var(--s6)" }}>
      <h3>Dar de baja la cuenta</h3>
      {!abierto ? (
        <>
          <p className="ayuda">La cuenta se desactiva en el acto y sus datos se eliminan de forma definitiva a los 30 días.</p>
          <button type="button" className="boton" onClick={() => setAbierto(true)}>Dar de baja la cuenta</button>
        </>
      ) : (
        <form onSubmit={enviar} className="campo" style={{ maxWidth: 520, gap: "var(--s3)" }}>
          <p>Al confirmar, en el acto:</p>
          <ul>
            <li>La cuenta queda desactivada y se cierra la sesión en la web y en todos sus dispositivos.</li>
            <li>Se cancela la suscripción: no se hacen más débitos.</li>
            <li>Sus datos se conservan, sin acceso, durante 30 días. En ese plazo puede pedir a soporte que reactive la cuenta.</li>
            <li>Pasados los 30 días se eliminan de forma definitiva la cuenta y todo su contenido: clientes, expedientes, protocolo, certificaciones, custodia, caja, comprobantes, legajos UIF, agenda y notas.</li>
            {esTitular && <li>Como titular, la escribanía también se elimina ese día. Sus integrantes conservan sus cuentas y les avisamos por correo.</li>}
          </ul>
          <p className="alerta">Antes de continuar, exporte lo que necesite conservar: índice de protocolo, comprobantes y caja.</p>
          <label className="campo">
            <span className="campo-titulo">Contraseña</span>
            <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <label className="campo">
            <span className="campo-titulo">Escriba su correo ({usuario.email}) para confirmar</span>
            <input type="email" autoComplete="off" required value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} />
          </label>
          {error && <p className="alerta error" role="alert">{error}</p>}
          <div style={{ display: "flex", gap: "var(--s2)" }}>
            <button type="submit" className="boton peligro" disabled={enviando || !password || !coincide}>{enviando ? "Un momento…" : "Dar de baja la cuenta"}</button>
            <button type="button" className="boton discreto" onClick={() => setAbierto(false)}>Volver</button>
          </div>
        </form>
      )}
    </section>
  );
}
