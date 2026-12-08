import { pool } from "../config/db.js";
import { AppError } from "../utils/errores.js";
import { logger } from "../utils/logger.js";

const EXPO_PUSH = "https://exp.host/--/api/v2/push/send";
const TOKEN_VALIDO = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]+\]$/;

/** Registra (o reasigna) el token de un dispositivo a la cuenta. */
export async function registrar(usuarioId, { token, plataforma }) {
  if (!TOKEN_VALIDO.test(String(token || ""))) throw new AppError("TOKEN_PUSH_INVALIDO", "Token de dispositivo invalido.", 400);
  if (!["ios", "android"].includes(plataforma)) throw new AppError("PLATAFORMA_INVALIDA", "Plataforma invalida.", 400);
  await pool.query(
    `INSERT INTO dispositivos_push (usuario_id, token, plataforma) VALUES (?, ?, ?)
     ON DUPLICATE KEY UPDATE usuario_id = VALUES(usuario_id), plataforma = VALUES(plataforma)`,
    [usuarioId, token, plataforma],
  );
}

/** Quita el token (al cerrar sesion en el dispositivo). Solo el de la propia cuenta. */
export async function quitar(usuarioId, token) {
  await pool.query("DELETE FROM dispositivos_push WHERE usuario_id = ? AND token = ?", [usuarioId, String(token || "")]);
}

/**
 * Envia un aviso a todos los dispositivos de las cuentas indicadas
 * (`usuarioIds = null` = todas las cuentas activas). Nunca lanza: un fallo
 * del servicio push no debe romper la operacion que lo disparo.
 * Titulo y cuerpo deben ser genericos: nada de nombres ni datos de requirentes.
 */
export async function enviar(usuarioIds, { titulo, cuerpo, datos = {} }) {
  try {
    const [filas] = usuarioIds
      ? usuarioIds.length
        ? await pool.query("SELECT token FROM dispositivos_push WHERE usuario_id IN (?)", [usuarioIds])
        : [[]]
      : await pool.query("SELECT d.token FROM dispositivos_push d JOIN usuarios u ON u.id = d.usuario_id WHERE u.activo = 1");
    if (!filas.length) return;
    const mensajes = filas.map((f) => ({ to: f.token, title: titulo, body: cuerpo, data: datos, sound: "default" }));
    for (let i = 0; i < mensajes.length; i += 100) {
      const lote = mensajes.slice(i, i + 100);
      const r = await fetch(EXPO_PUSH, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(lote) });
      const json = await r.json().catch(() => null);
      // Tokens dados de baja (app desinstalada): se limpian para no reintentar.
      const muertos = (json?.data || []).map((t, k) => (t?.details?.error === "DeviceNotRegistered" ? lote[k].to : null)).filter(Boolean);
      if (muertos.length) await pool.query("DELETE FROM dispositivos_push WHERE token IN (?)", [muertos]);
    }
  } catch (e) {
    logger.warn("push-envio", { error: e.message });
  }
}
