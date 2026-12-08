/**
 * Baja de cuenta pedida por la propia persona (desde la web o la app movil).
 *
 *   pedido --30 dias de baja logica--> BORRADO DEFINITIVO
 *     |            |                       |
 *     |            +-- aviso 3 dias antes  +-- correo de constancia
 *     +-- correo con el detalle de lo hecho; soporte puede revertir
 *
 * Al pedirla, en el acto:
 *   - la cuenta queda desactivada (`activo = 0`): no se puede ingresar;
 *   - se cierran todas las sesiones abiertas (web y app) y se desvinculan
 *     los telefonos que recibian avisos;
 *   - se cancela la suscripcion de Mercado Pago, si habia una;
 *   - los datos NO se tocan: quedan 30 dias por si el pedido fue un error.
 * Pasado el plazo, `bajaCuenta.eliminarCuenta` borra todo, igual que una
 * prueba vencida, y queda solo la constancia en `cuentas_eliminadas`.
 *
 * Trazabilidad: cada paso deja un evento en `auditoria` y un correo a la
 * cuenta y al equipo de Doy Fe (BAJAS_CORREO_AVISO). Si la cuenta es titular
 * de una escribania, tambien se avisa a quienes la integran: el equipo
 * desaparece con el borrado definitivo.
 */
import { pool } from "../config/db.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/errores.js";
import { logger } from "../utils/logger.js";
import { ZONA } from "../utils/fechas.js";
import { enviarCorreo, escaparHtml } from "./correo.js";
import { eliminarCuenta } from "./bajaCuenta.js";
import { auditoria } from "./auditoria.js";
import { cambiarEstadoSuscripcion } from "./mercadopago.js";
import { cerrarSesionesDe, invalidarCache } from "../auth/repositorio.js";

export const DIAS_BAJA_LOGICA = 30;
const correoEquipoDoyFe = () => env.bajas?.correoAviso || env.beta.correoAviso;

const formatoFecha = (v) =>
  new Date(`${String(v instanceof Date ? v.toISOString() : v).slice(0, 10)}T12:00:00`).toLocaleDateString("es-AR", { day: "2-digit", month: "long", year: "numeric", timeZone: ZONA });
const formatoFechaHora = (v) => new Date(v).toLocaleString("es-AR", { timeZone: ZONA, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
const trato = (u) => (u.nombre ? `Hola ${u.nombre}` : "Hola");

/** Correo en texto + html simple a partir de parrafos y una lista opcional. */
function armarCorreo(parrafos, lista = null, despues = []) {
  const texto = [...parrafos, ...(lista ? [lista.map((l) => `- ${l}`).join("\n")] : []), ...despues, "Doy Fe"].join("\n\n");
  const p = (t) => `<p>${escaparHtml(t).replace(/\n/g, "<br>")}</p>`;
  const html = `<div style="font-family:sans-serif;max-width:600px;margin:auto;color:#1b1f24">${parrafos.map(p).join("")}${
    lista ? `<ul>${lista.map((l) => `<li>${escaparHtml(l)}</li>`).join("")}</ul>` : ""
  }${despues.map(p).join("")}<p style="color:#566069">Doy Fe</p></div>`;
  return { texto, html };
}

/** Las respuestas a estos correos ("responda este correo") llegan al equipo de Doy Fe. */
async function enviar(para, asunto, contenido) {
  if (!para) return;
  await enviarCorreo({ para, asunto, ...contenido, responderA: correoEquipoDoyFe() }).catch((e) => logger.warn("baja-correo", { codigo: e.code || "envio" }));
}

/** Integrantes activos del equipo del que la cuenta es titular (para avisarles). */
async function integrantesSiEsTitular(usuarioId) {
  const [filas] = await pool.query(
    `SELECT u.email, u.nombre, e.nombre AS equipo
       FROM equipos e
       JOIN equipo_miembros m ON m.equipo_id = e.id AND m.usuario_id <> e.titular_usuario_id AND m.estado <> 'retirado'
       JOIN usuarios u ON u.id = m.usuario_id AND u.activo = 1
      WHERE e.titular_usuario_id = ?`,
    [usuarioId],
  );
  return filas;
}

/**
 * Pide la baja de la propia cuenta. Exige la contrasena Y el correo escrito a
 * mano, para que una sesion olvidada abierta no alcance para borrar una
 * escribania. (Quien entra siempre con codigo por correo puede restablecer
 * la contrasena antes.)
 */
export async function solicitar(usuarioId, { password, confirmacionEmail, verificarPassword, origen = "web" }) {
  const [[u]] = await pool.query(
    "SELECT id, email, nombre, activo, es_admin, password_hash, mp_preapproval_id, estado_suscripcion, baja_solicitada_en FROM usuarios WHERE id = ?",
    [usuarioId],
  );
  if (!u || !u.activo) throw new AppError("NO_AUTENTICADO", "Sesion invalida.", 401);
  if (u.es_admin) throw new AppError("DATOS_INVALIDOS", "La cuenta operadora de la plataforma no se da de baja desde aca.", 400);
  if (u.baja_solicitada_en) throw new AppError("BAJA_YA_SOLICITADA", "La baja de esta cuenta ya fue solicitada.", 409);
  if (String(confirmacionEmail || "").trim().toLowerCase() !== u.email.toLowerCase()) {
    throw new AppError("CONFIRMACION_INVALIDA", "Escriba el correo exacto de la cuenta para confirmar la baja.", 400);
  }
  if (!(await verificarPassword(String(password || ""), u.password_hash))) {
    throw new AppError("CREDENCIALES_INVALIDAS", "La contraseña no es correcta.", 401);
  }

  // 1. Suscripcion: se cancela antes de desactivar, para no seguir cobrando.
  let suscripcion = "sin_suscripcion";
  if (u.mp_preapproval_id && !["cancelada", "sin_suscripcion"].includes(u.estado_suscripcion)) {
    try {
      await cambiarEstadoSuscripcion(u.mp_preapproval_id, "cancelled");
      await pool.query("UPDATE usuarios SET estado_suscripcion = 'cancelada' WHERE id = ?", [u.id]);
      suscripcion = "cancelada";
    } catch (e) {
      // No frena la baja: queda registrado y el equipo de Doy Fe lo cancela a mano.
      suscripcion = "error";
      logger.error("baja-cancelar-suscripcion", { cantidad: u.id, codigo: e.codigo || e.code || "error" });
    }
  }

  // 2. Baja logica: desactivar, programar el borrado y cortar sesiones y avisos.
  const ahora = new Date();
  await pool.query(
    `UPDATE usuarios
        SET activo = 0, baja_solicitada_en = NOW(), baja_definitiva_en = DATE_ADD(CURDATE(), INTERVAL ? DAY), baja_aviso_enviado = 0
      WHERE id = ?`,
    [DIAS_BAJA_LOGICA, u.id],
  );
  await cerrarSesionesDe(u.id);
  await pool.query("DELETE FROM dispositivos_push WHERE usuario_id = ?", [u.id]);
  invalidarCache(u.id);
  const [[f]] = await pool.query("SELECT baja_definitiva_en AS definitiva FROM usuarios WHERE id = ?", [u.id]);
  await auditoria.evento("cuenta.baja_solicitada", null, { cantidad: u.id, motivo: `origen_${origen}`, codigo: suscripcion });

  // 3. Correos: la cuenta, su equipo (si es titular) y Doy Fe.
  const integrantes = await integrantesSiEsTitular(u.id);
  const fechaDefinitiva = formatoFecha(f.definitiva);
  const hecho = [
    `La cuenta quedó desactivada el ${formatoFechaHora(ahora)}: ya no se puede ingresar.`,
    "Se cerraron todas las sesiones abiertas, en la web y en la app, y los teléfonos dejaron de recibir avisos.",
    suscripcion === "cancelada"
      ? "La suscripción de Mercado Pago quedó cancelada: no se harán más débitos."
      : suscripcion === "error"
        ? "No pudimos cancelar la suscripción de Mercado Pago de forma automática. Nuestro equipo la cancela a mano en el día; no se harán más débitos."
        : "La cuenta no tenía una suscripción activa.",
    `Sus datos se conservan, sin acceso, hasta el ${fechaDefinitiva}.`,
    `El ${fechaDefinitiva} se eliminan de forma definitiva e irreversible la cuenta y todo su contenido: clientes, expedientes, protocolo, certificaciones, custodia, caja, comprobantes, legajos UIF, agenda y notas. No guardamos copias.`,
  ];
  if (integrantes.length) {
    const quienes = integrantes.length === 1 ? "la persona que la integra conserva su cuenta" : `las ${integrantes.length} personas que la integran conservan sus cuentas`;
    hecho.push(`Ese mismo día se elimina la escribanía ${integrantes[0].equipo}: ${quienes}, pero deja de compartir su trabajo con la escribanía. ${integrantes.length === 1 ? "Le" : "Les"} avisamos por correo.`);
  }
  await enviar(
    u.email,
    "Doy Fe: recibimos su pedido de baja",
    armarCorreo([`${trato(u)}. Recibimos el pedido de baja de su cuenta de Doy Fe (${u.email}). Esto es lo que hicimos:`], hecho, [
      `Si el pedido fue un error o cambia de opinión, responda este correo o escriba a soporte antes del ${fechaDefinitiva} y reactivamos la cuenta con todos sus datos.`,
      "Si usted no pidió la baja, avísenos de inmediato respondiendo este correo.",
    ]),
  );
  for (const i of integrantes) {
    await enviar(
      i.email,
      `Doy Fe: la escribanía ${i.equipo} se da de baja`,
      armarCorreo([
        `${trato(i)}. La titular o el titular de ${i.equipo} pidió la baja de su cuenta de Doy Fe. El ${fechaDefinitiva} la escribanía se elimina de Doy Fe junto con los datos de esa cuenta.`,
        "Su cuenta y lo que usted cargó a su nombre se conservan. Desde esa fecha deja de compartir expedientes y agenda con la escribanía.",
        "Si tiene dudas, consulte con la titular o el titular de la escribanía.",
      ]),
    );
  }
  await enviar(
    correoEquipoDoyFe(),
    `[Doy Fe] Baja solicitada: cuenta #${u.id}`,
    armarCorreo(
      [`Una cuenta pidió la baja desde ${origen === "movil" ? "la app móvil" : "la web"}.`],
      [
        `Cuenta: #${u.id} (${u.email})`,
        `Solicitada: ${formatoFechaHora(ahora)}`,
        `Borrado definitivo: ${fechaDefinitiva}`,
        `Suscripción: ${{ cancelada: "cancelada en Mercado Pago", error: "FALLÓ la cancelación en Mercado Pago: cancelar a mano", sin_suscripcion: "no tenía" }[suscripcion]}`,
        `Titular de escribanía: ${integrantes.length ? `sí, ${integrantes.length} integrante(s) avisado(s)` : "no"}`,
      ],
      ["Para revertirla antes del plazo, reactivar la cuenta desde el panel de Operación."],
    ),
  );

  return { bajaDefinitivaEn: String(f.definitiva instanceof Date ? f.definitiva.toISOString() : f.definitiva).slice(0, 10), suscripcion };
}

/**
 * Revierte una baja pendiente (cuando soporte reactiva la cuenta desde el
 * panel). No hace nada si la cuenta no tenia una baja en curso.
 * La suscripcion cancelada NO se recupera: hay que volver a suscribirse.
 */
export async function revertirSiCorresponde(usuarioId, operadorId) {
  const [[u]] = await pool.query("SELECT id, email, nombre, baja_solicitada_en FROM usuarios WHERE id = ?", [usuarioId]);
  if (!u?.baja_solicitada_en) return false;
  await pool.query("UPDATE usuarios SET baja_solicitada_en = NULL, baja_definitiva_en = NULL, baja_aviso_enviado = 0 WHERE id = ?", [u.id]);
  invalidarCache(u.id);
  await auditoria.evento("cuenta.baja_revertida", null, { cantidad: u.id, motivo: `operador_${operadorId}` });
  await enviar(
    u.email,
    "Doy Fe: su cuenta fue reactivada",
    armarCorreo([
      `${trato(u)}. Cancelamos la baja de su cuenta de Doy Fe (${u.email}): la cuenta está activa otra vez y sus datos quedan como estaban.`,
      "La suscripción se había cancelado al pedir la baja. Para seguir iniciando documentos nuevos, vuelva a activarla desde Suscripción en la web.",
      "Si usted no pidió reactivar la cuenta, avísenos respondiendo este correo.",
    ]),
  );
  await enviar(correoEquipoDoyFe(), `[Doy Fe] Baja revertida: cuenta #${u.id}`, armarCorreo([`La baja de la cuenta #${u.id} (${u.email}) se revirtió desde el panel de Operación (operador #${operadorId}).`]));
  return true;
}

/**
 * Pasada periodica: aviso 3 dias antes y borrado definitivo al vencer el plazo.
 * Idempotente: correrla dos veces no repite avisos ni borra de mas.
 */
export async function revisar() {
  const r = { avisos: 0, eliminadas: 0 };

  const [porVencer] = await pool.query(
    `SELECT id, email, nombre, baja_definitiva_en FROM usuarios
      WHERE baja_solicitada_en IS NOT NULL AND activo = 0 AND es_admin = 0 AND baja_aviso_enviado = 0
        AND DATEDIFF(baja_definitiva_en, CURDATE()) BETWEEN 1 AND 3`,
  );
  for (const u of porVencer) {
    await enviar(
      u.email,
      "Doy Fe: último aviso antes de eliminar su cuenta",
      armarCorreo([
        `${trato(u)}. El ${formatoFecha(u.baja_definitiva_en)} eliminamos de forma definitiva su cuenta de Doy Fe y todo su contenido, como pidió.`,
        "Si quiere conservarla, responda este correo antes de esa fecha y la reactivamos. Pasada la fecha no hay forma de recuperar los datos.",
      ]),
    );
    await pool.query("UPDATE usuarios SET baja_aviso_enviado = 1 WHERE id = ?", [u.id]);
    r.avisos += 1;
  }

  const [aBorrar] = await pool.query(
    `SELECT id, email, nombre, baja_solicitada_en FROM usuarios
      WHERE baja_solicitada_en IS NOT NULL AND activo = 0 AND es_admin = 0 AND baja_definitiva_en <= CURDATE()`,
  );
  for (const u of aBorrar) {
    try {
      const { filas } = await eliminarCuenta(u.id, "baja_voluntaria");
      r.eliminadas += 1;
      await auditoria.evento("cuenta.baja_definitiva", null, { cantidad: filas, motivo: "baja_voluntaria" });
      // El correo se guardo antes del borrado: es el ultimo uso que se le da.
      await enviar(
        u.email,
        "Doy Fe: su cuenta fue eliminada",
        armarCorreo([
          `${trato(u)}. Como pidió el ${formatoFecha(u.baja_solicitada_en)}, eliminamos de forma definitiva su cuenta de Doy Fe y todo su contenido (${filas} registros).`,
          "Conservamos solo una constancia de la baja, sin su correo en claro, para poder responder si alguna vez nos consultan por ella.",
          "Gracias por haber trabajado con Doy Fe.",
        ]),
      );
      await enviar(correoEquipoDoyFe(), `[Doy Fe] Cuenta eliminada: #${u.id}`, armarCorreo([`Se completó el borrado definitivo de la cuenta #${u.id} (baja voluntaria del ${formatoFecha(u.baja_solicitada_en)}): ${filas} registros.`]));
    } catch (e) {
      logger.error("baja-borrado-definitivo", { cantidad: u.id, codigo: e.codigo || e.code || "error" });
    }
  }
  return r;
}

let temporizador = null;
export function programarBajas() {
  if (temporizador) return;
  const correr = () =>
    revisar()
      .then((r) => {
        if (r.avisos || r.eliminadas) logger.info("Revision de bajas voluntarias", r);
      })
      .catch((e) => logger.error("Fallo la revision de bajas voluntarias", { codigo: e.code || e.codigo || "error" }));
  setTimeout(correr, 90_000).unref();
  temporizador = setInterval(correr, 6 * 60 * 60 * 1000);
  temporizador.unref();
}
