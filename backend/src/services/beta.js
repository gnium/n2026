/**
 * Panel BETA: las escribanias reportan errores y piden funcionalidades
 * mientras la app esta en beta. Cada reporte nuevo se avisa por correo al
 * equipo de Doy Fe con el asunto "[DOY FE][BUG] <titulo>" o
 * "[DOY FE][PEDIDO] <titulo>".
 *
 * Cada cuenta ve solo sus propios reportes.
 */
import { pool } from "../config/db.js";
import { env } from "../config/env.js";
import { AppError } from "../utils/errores.js";
import { logger } from "../utils/logger.js";
import { enviarCorreo, escaparHtml } from "./correo.js";

const MAX_TITULO = 200;
const MAX_DESCRIPCION = 4000;
const TIPOS = { bug: "BUG", pedido: "PEDIDO" };
const limpio = (v, n) => String(v ?? "").trim().slice(0, n) || null;

function aVista(r) {
  return {
    id: r.id,
    tipo: r.tipo,
    titulo: r.titulo,
    descripcion: r.descripcion,
    estado: r.estado,
    creadoEn: r.creado_en,
  };
}

/** Reportes propios de una cuenta, del mas nuevo al mas viejo. */
export async function listarMios(usuarioId) {
  const [rows] = await pool.query(
    `SELECT id, tipo, titulo, descripcion, estado, creado_en
       FROM beta_reportes
      WHERE usuario_id = ?
      ORDER BY creado_en DESC
      LIMIT 200`,
    [usuarioId],
  );
  return rows.map(aVista);
}

/** Arma el asunto del correo. Sin saltos de linea: van en un encabezado. */
export function asuntoCorreo(tipo, titulo) {
  const t = String(titulo).replace(/[\r\n]+/g, " ").trim();
  return `[DOY FE][${TIPOS[tipo]}] ${t}`;
}

async function avisarPorCorreo(reporte, usuarioId) {
  const [[u]] = await pool.query(
    `SELECT u.email, u.nombre, e.nombre AS equipo
       FROM usuarios u
       LEFT JOIN equipo_miembros em ON em.usuario_id = u.id
       LEFT JOIN equipos e ON e.id = em.equipo_id
      WHERE u.id = ?
      LIMIT 1`,
    [usuarioId],
  );
  const quien = [u?.nombre, u?.email].filter(Boolean).join(" · ") || `usuario #${usuarioId}`;
  const escribania = u?.equipo || "—";
  const tipo = TIPOS[reporte.tipo];

  const texto = [
    `Nuevo ${tipo} en el panel BETA de Doy Fe`,
    "",
    `Título: ${reporte.titulo}`,
    `De: ${quien}`,
    `Escribanía: ${escribania}`,
    `Reporte #${reporte.id}`,
    "",
    reporte.descripcion,
  ].join("\n");

  const html = `
    <p><strong>Nuevo ${tipo}</strong> en el panel BETA de Doy Fe</p>
    <p><strong>Título:</strong> ${escaparHtml(reporte.titulo)}<br>
       <strong>De:</strong> ${escaparHtml(quien)}<br>
       <strong>Escribanía:</strong> ${escaparHtml(escribania)}<br>
       <strong>Reporte:</strong> #${reporte.id}</p>
    <p style="white-space:pre-wrap">${escaparHtml(reporte.descripcion)}</p>`;

  return enviarCorreo({ para: env.beta.correoAviso, asunto: asuntoCorreo(reporte.tipo, reporte.titulo), texto, html });
}

/** Crea un reporte (bug o pedido) y avisa por correo al equipo. */
export async function crear(usuarioId, { tipo, titulo, descripcion }) {
  if (!TIPOS[tipo]) throw new AppError("DATOS_INVALIDOS", "Indique si es un error o un pedido.", 400);
  const ti = limpio(titulo, MAX_TITULO);
  const de = limpio(descripcion, MAX_DESCRIPCION);
  if (!ti) throw new AppError("DATOS_INVALIDOS", "Ingrese un título.", 400);
  if (!de) throw new AppError("DATOS_INVALIDOS", "Describa el error o el pedido.", 400);

  const [r] = await pool.query(
    "INSERT INTO beta_reportes (usuario_id, tipo, titulo, descripcion) VALUES (?, ?, ?, ?)",
    [usuarioId, tipo, ti, de],
  );
  const [[fila]] = await pool.query(
    "SELECT id, tipo, titulo, descripcion, estado, creado_en FROM beta_reportes WHERE id = ?",
    [r.insertId],
  );
  const reporte = aVista(fila);

  // El reporte ya quedo guardado: si el correo falla, no se lo hacemos
  // perder al usuario. Solo queda en el log.
  try {
    const { enviado } = await avisarPorCorreo(reporte, usuarioId);
    if (!enviado) logger.warn("Reporte BETA guardado sin aviso por correo", { id: reporte.id });
  } catch (e) {
    logger.warn("Reporte BETA: fallo el aviso por correo", { id: reporte.id, error: e.message });
  }

  return reporte;
}
