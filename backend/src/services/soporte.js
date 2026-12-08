/**
 * Panel de operacion de la plataforma (root de Doy Fe).
 *
 * REGLA DE ESTE MODULO: solo metadatos y agregados. Nunca devuelve contenido
 * de las escribanias -ni clientes, ni expedientes, ni protocolo, ni
 * comprobantes, ni documentos-. De las tablas con datos de las partes solo se
 * leen CONTEOS (cuantos clientes tiene una cuenta), jamas sus filas. Asi el
 * operador puede dar soporte sin poder mirar una escritura, que es la promesa
 * central del producto (docs/PRIVACIDAD.md).
 *
 * Quien accede: `usuarios.es_admin`, que se asigna unicamente a la primera
 * cuenta registrada en la instalacion, es decir al operador de la plataforma.
 * El titular de cada escribania NO es es_admin: su rol sale de equipo_miembros.
 */
import { pool } from "../config/db.js";
import { AppError } from "../utils/errores.js";
import { eliminarCuenta } from "./bajaCuenta.js";
import { revertirSiCorresponde } from "./bajaVoluntaria.js";
import { cerrarSesionesDe } from "../auth/repositorio.js";
import { enPrueba, pruebaVencida } from "./prueba.js";

const dias = (v, def = 30) => Math.min(Math.max(Number(v) || def, 1), 365);

/** Datos para los graficos del dashboard: tendencias mensuales y alertas. */
export async function tendencias() {
  const [registros] = await pool.query(
    `SELECT DATE_FORMAT(creado_en, '%Y-%m') AS mes, COUNT(*) AS total
       FROM usuarios
      WHERE creado_en >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
      GROUP BY mes ORDER BY mes ASC`,
  );
  const [documentos] = await pool.query(
    `SELECT DATE_FORMAT(iniciado_en, '%Y-%m') AS mes,
            SUM(estado = 'completada') AS completados,
            SUM(estado = 'fallida') AS fallidos
       FROM ejecuciones
      WHERE iniciado_en >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
      GROUP BY mes ORDER BY mes ASC`,
  );
  const [suscripciones] = await pool.query(
    "SELECT estado_suscripcion AS estado, COUNT(*) AS n FROM usuarios GROUP BY estado_suscripcion",
  );
  const [[invPorVencer]] = await pool.query(
    `SELECT COUNT(*) AS total FROM invitaciones_plataforma
      WHERE aceptada_en IS NULL AND cancelada_en IS NULL
        AND expira_en >= NOW() AND expira_en <= DATE_ADD(NOW(), INTERVAL 7 DAY)`,
  );
  const [[pruebasPorVencer]] = await pool.query(
    `SELECT COUNT(*) AS total FROM usuarios
      WHERE prueba_termina_en IS NOT NULL
        AND prueba_termina_en >= CURDATE()
        AND DATEDIFF(prueba_termina_en, CURDATE()) <= 7
        AND estado_suscripcion <> 'activa'`,
  );
  const [ingresosMensuales] = await pool.query(
    `SELECT DATE_FORMAT(creado_en, '%Y-%m') AS mes, SUM(monto_ars) AS totalArs
       FROM cargos_uso
      WHERE creado_en >= DATE_SUB(NOW(), INTERVAL 6 MONTH)
      GROUP BY mes ORDER BY mes ASC`,
  );
  return {
    registrosMensuales: registros.map((r) => ({ mes: r.mes, total: Number(r.total) })),
    documentosMensuales: documentos.map((r) => ({
      mes: r.mes,
      completados: Number(r.completados || 0),
      fallidos: Number(r.fallidos || 0),
    })),
    suscripciones: Object.fromEntries(suscripciones.map((s) => [s.estado, Number(s.n)])),
    alertas: {
      invitacionesPorVencer: Number(invPorVencer.total),
      pruebasPorVencer: Number(pruebasPorVencer.total),
    },
    ingresosMensuales: ingresosMensuales.map((r) => ({ mes: r.mes, totalArs: Number(r.totalArs) })),
  };
}

/** Detalle de suscripciones para el control de ventas. */
export async function suscripciones(periodo) {
  const d = dias(periodo);
  const [activas] = await pool.query(
    `SELECT u.id, u.email, u.nombre, u.estado_suscripcion, u.proximo_cobro_en,
            p.nombre AS plan, p.precio_mensual_ars,
            e.nombre AS equipo,
            COALESCE((SELECT SUM(c.monto_ars) FROM cargos_uso c WHERE c.usuario_id = u.id AND c.creado_en >= DATE_SUB(NOW(), INTERVAL ? DAY)), 0) AS usoArs,
            COALESCE((SELECT SUM(c.monto_ars) FROM cargos_uso c WHERE c.usuario_id = u.id AND c.facturado_en IS NOT NULL AND c.creado_en >= DATE_SUB(NOW(), INTERVAL ? DAY)), 0) AS cobradoArs
       FROM usuarios u
       LEFT JOIN planes p ON p.id = u.plan_id
       LEFT JOIN equipo_miembros m ON m.usuario_id = u.id
       LEFT JOIN equipos e ON e.id = m.equipo_id
      WHERE u.estado_suscripcion IN ('activa','pendiente','pausada')
      ORDER BY p.precio_mensual_ars DESC, u.nombre`,
    [d, d],
  );
  const mrr = activas.filter((r) => r.estado_suscripcion === "activa").reduce((s, r) => s + Number(r.precio_mensual_ars || 0), 0);
  const [movimientos] = await pool.query(
    `SELECT u.id, u.email, u.nombre, u.estado_suscripcion, u.creado_en,
            p.nombre AS plan
       FROM usuarios u
       LEFT JOIN planes p ON p.id = u.plan_id
      WHERE u.estado_suscripcion IN ('activa','cancelada','pausada') AND u.creado_en >= DATE_SUB(NOW(), INTERVAL ? DAY)
      ORDER BY u.creado_en DESC
      LIMIT 50`,
    [d],
  );
  return {
    dias: d,
    mrr,
    activas: activas.map((r) => ({
      id: r.id,
      email: r.email,
      nombre: r.nombre,
      equipo: r.equipo,
      plan: r.plan,
      precioArs: Number(r.precio_mensual_ars || 0),
      estado: r.estado_suscripcion,
      proximoCobro: r.proximo_cobro_en,
      usoArs: Number(r.usoArs),
      cobradoArs: Number(r.cobradoArs),
    })),
    movimientos: movimientos.map((r) => ({
      id: r.id,
      email: r.email,
      nombre: r.nombre,
      plan: r.plan,
      estado: r.estado_suscripcion,
      creadoEn: r.creado_en,
    })),
  };
}

/** Indicadores de la plataforma para el periodo. */
export async function resumen(periodo) {
  const d = dias(periodo);
  const [[cuentas]] = await pool.query(
    `SELECT COUNT(*) AS total,
            SUM(activo = 1) AS activas,
            SUM(creado_en >= DATE_SUB(NOW(), INTERVAL ? DAY)) AS altas,
            SUM(ultimo_acceso >= DATE_SUB(NOW(), INTERVAL ? DAY)) AS conAcceso
       FROM usuarios`,
    [d, d],
  );
  const [[equipos]] = await pool.query("SELECT COUNT(*) AS total FROM equipos");
  const [[prueba]] = await pool.query(
    `SELECT SUM(prueba_termina_en >= CURDATE()) AS enPrueba,
            SUM(prueba_termina_en >= CURDATE() AND DATEDIFF(prueba_termina_en, CURDATE()) <= 7) AS pruebaPorVencer,
            SUM(prueba_termina_en < CURDATE()) AS vencidas,
            SUM(eliminacion_programada_en IS NOT NULL AND eliminacion_programada_en <= CURDATE()) AS aEliminar
       FROM usuarios
      WHERE estado_suscripcion <> 'activa' AND prueba_termina_en IS NOT NULL`,
  );
  const [suscripciones] = await pool.query("SELECT estado_suscripcion AS estado, COUNT(*) AS n FROM usuarios GROUP BY estado_suscripcion");
  const [[uso]] = await pool.query(
    `SELECT COUNT(*) AS ejecuciones,
            SUM(estado = 'completada') AS completadas,
            SUM(estado = 'fallida') AS fallidas,
            COALESCE(SUM(costo_usd), 0) AS costoUsd
       FROM ejecuciones WHERE iniciado_en >= DATE_SUB(NOW(), INTERVAL ? DAY)`,
    [d],
  );
  const [[facturado]] = await pool.query(
    `SELECT COUNT(*) AS cargos, COALESCE(SUM(monto_ars), 0) AS montoArs, COALESCE(SUM(costo_ia_usd), 0) AS costoIaUsd
       FROM cargos_uso WHERE creado_en >= DATE_SUB(NOW(), INTERVAL ? DAY)`,
    [d],
  );
  // Embudo: cada etapa cuenta cuentas distintas, no eventos.
  const [[embudo]] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM usuarios WHERE creado_en >= DATE_SUB(NOW(), INTERVAL ? DAY)) AS registradas,
       (SELECT COUNT(DISTINCT u.id) FROM usuarios u JOIN ejecuciones e ON e.usuario_id = u.id
         WHERE u.creado_en >= DATE_SUB(NOW(), INTERVAL ? DAY)) AS probaron,
       (SELECT COUNT(DISTINCT u.id) FROM usuarios u JOIN ejecuciones e ON e.usuario_id = u.id AND e.estado = 'completada'
         WHERE u.creado_en >= DATE_SUB(NOW(), INTERVAL ? DAY)) AS completaronUno,
       (SELECT COUNT(*) FROM usuarios WHERE creado_en >= DATE_SUB(NOW(), INTERVAL ? DAY) AND estado_suscripcion = 'activa') AS suscribieron`,
    [d, d, d, d],
  );
  return {
    dias: d,
    cuentas: { total: Number(cuentas.total), activas: Number(cuentas.activas || 0), altas: Number(cuentas.altas || 0), conAccesoEnPeriodo: Number(cuentas.conAcceso || 0) },
    escribanias: Number(equipos.total),
    prueba: {
      enPrueba: Number(prueba.enPrueba || 0),
      porVencer: Number(prueba.pruebaPorVencer || 0),
      vencidas: Number(prueba.vencidas || 0),
      aEliminar: Number(prueba.aEliminar || 0),
    },
    suscripciones: Object.fromEntries(suscripciones.map((s) => [s.estado, Number(s.n)])),
    uso: {
      ejecuciones: Number(uso.ejecuciones),
      completadas: Number(uso.completadas || 0),
      fallidas: Number(uso.fallidas || 0),
      costoIaUsd: Number(uso.costoUsd),
    },
    facturacion: { cargos: Number(facturado.cargos), montoArs: Number(facturado.montoArs), costoIaUsd: Number(facturado.costoIaUsd) },
    embudo: {
      registradas: Number(embudo.registradas),
      probaron: Number(embudo.probaron),
      completaronUno: Number(embudo.completaronUno),
      suscribieron: Number(embudo.suscribieron),
    },
  };
}

const SELECT_CUENTA = `
  SELECT u.id, u.email, u.nombre, u.activo, u.es_admin, u.creado_en, u.ultimo_acceso,
         u.estado_suscripcion, u.proximo_cobro_en, u.prueba_termina_en, u.eliminacion_programada_en,
         p.nombre AS plan, p.precio_mensual_ars AS planPrecio,
         e.id AS equipoId, e.nombre AS equipo, m.rol, m.estado AS estadoEquipo,
         (SELECT COUNT(*) FROM ejecuciones x WHERE x.usuario_id = u.id AND x.iniciado_en >= DATE_SUB(NOW(), INTERVAL :dias DAY)) AS documentos,
         (SELECT COUNT(*) FROM ejecuciones x WHERE x.usuario_id = u.id AND x.estado = 'fallida' AND x.iniciado_en >= DATE_SUB(NOW(), INTERVAL :dias DAY)) AS fallidas,
         (SELECT COALESCE(SUM(x.costo_usd), 0) FROM ejecuciones x WHERE x.usuario_id = u.id AND x.iniciado_en >= DATE_SUB(NOW(), INTERVAL :dias DAY)) AS costoIaUsd,
         (SELECT COALESCE(SUM(c.monto_ars), 0) FROM cargos_uso c WHERE c.usuario_id = u.id AND c.creado_en >= DATE_SUB(NOW(), INTERVAL :dias DAY)) AS facturadoArs,
         (SELECT COUNT(*) FROM clientes cl WHERE cl.usuario_id = u.id) AS clientes,
         (SELECT COUNT(*) FROM expedientes ex WHERE ex.usuario_id = u.id) AS expedientes,
         (SELECT COUNT(*) FROM comprobantes co WHERE co.usuario_id = u.id) AS comprobantes,
         (SELECT f.arca_entorno FROM configuracion_fiscal f WHERE f.usuario_id = u.id) AS arca,
         (SELECT g.email FROM google_cuentas g WHERE g.usuario_id = u.id) AS google
    FROM usuarios u
    LEFT JOIN planes p ON p.id = u.plan_id
    LEFT JOIN equipo_miembros m ON m.usuario_id = u.id
    LEFT JOIN equipos e ON e.id = m.equipo_id`;

const cuentaAVista = (r) => ({
  id: r.id,
  email: r.email,
  nombre: r.nombre,
  activo: Boolean(r.activo),
  esRoot: Boolean(r.es_admin),
  creadoEn: r.creado_en,
  ultimoAcceso: r.ultimo_acceso,
  equipoId: r.equipoId,
  equipo: r.equipo,
  rol: r.es_admin ? "root" : r.rol || "escribano",
  estadoEquipo: r.estadoEquipo,
  plan: r.plan,
  planPrecioArs: r.planPrecio != null ? Number(r.planPrecio) : null,
  suscripcion: r.estado_suscripcion,
  proximoCobro: r.proximo_cobro_en,
  pruebaTerminaEn: r.prueba_termina_en,
  eliminacionEn: r.eliminacion_programada_en,
  // Calculado como en el resto del sistema: por fecha, no por `estado_suscripcion`.
  enPrueba: enPrueba(r),
  pruebaVencida: pruebaVencida(r),
  documentos: Number(r.documentos),
  fallidas: Number(r.fallidas),
  costoIaUsd: Number(r.costoIaUsd),
  facturadoArs: Number(r.facturadoArs),
  // Conteos, no contenido: cuantos tiene, nunca cuales.
  volumen: { clientes: Number(r.clientes), expedientes: Number(r.expedientes), comprobantes: Number(r.comprobantes) },
  arca: r.arca || "apagado",
  googleConectado: Boolean(r.google),
});

/** Listado de cuentas para soporte, con busqueda por nombre o correo. */
export async function cuentas({ q, periodo, soloProblemas } = {}) {
  const d = dias(periodo);
  const busqueda = String(q || "").trim().slice(0, 100);
  const [rows] = await pool.query(
    `${SELECT_CUENTA}
      WHERE (:q = '' OR u.email LIKE :like OR u.nombre LIKE :like OR e.nombre LIKE :like)
      ORDER BY u.ultimo_acceso IS NULL, u.ultimo_acceso DESC, u.id DESC
      LIMIT 200`,
    { dias: d, q: busqueda, like: `%${busqueda}%` },
  );
  const lista = rows.map(cuentaAVista);
  return { dias: d, total: lista.length, cuentas: soloProblemas ? lista.filter((c) => c.fallidas > 0 || !c.activo || c.estadoEquipo === "suspendido") : lista };
}

/**
 * Ficha de soporte de una cuenta: su estado y sus ultimas ejecuciones, con
 * metadatos del pipeline (estado, tipo de acto detectado, error, costo).
 * `ejecuciones` no guarda texto del documento ni datos de las partes.
 */
export async function cuenta(id, periodo) {
  const d = dias(periodo);
  const [[r]] = await pool.query(`${SELECT_CUENTA} WHERE u.id = :id`, { dias: d, id });
  if (!r) throw new AppError("NO_ENCONTRADO", "La cuenta no existe.", 404);
  const [ejecuciones] = await pool.query(
    `SELECT id, estado, tipo_acto_detectado AS tipoActo, iniciado_en AS iniciadoEn, duracion_ms AS duracionMs,
            tokens_entrada AS tokensEntrada, tokens_salida AS tokensSalida, costo_usd AS costoUsd
       FROM ejecuciones WHERE usuario_id = ? ORDER BY id DESC LIMIT 15`,
    [id],
  );
  const [skills] = await pool.query(
    `SELECT es.skill_clave AS skill, es.estado, es.codigo_error AS error, COUNT(*) AS n
       FROM ejecuciones_skills es JOIN ejecuciones e ON e.id = es.ejecucion_id
      WHERE e.usuario_id = ? AND es.estado = 'fallido' AND e.iniciado_en >= DATE_SUB(NOW(), INTERVAL ? DAY)
      GROUP BY es.skill_clave, es.estado, es.codigo_error ORDER BY n DESC LIMIT 10`,
    [id, d],
  );
  const [cargos] = await pool.query(
    "SELECT id, monto_ars AS montoArs, costo_ia_usd AS costoIaUsd, facturado_en AS facturadoEn, creado_en AS creadoEn FROM cargos_uso WHERE usuario_id = ? ORDER BY id DESC LIMIT 10",
    [id],
  );
  return {
    ...cuentaAVista(r),
    ejecuciones: ejecuciones.map((e) => ({ ...e, costoUsd: e.costoUsd != null ? Number(e.costoUsd) : null })),
    fallasPorSkill: skills.map((s) => ({ ...s, n: Number(s.n) })),
    cargos: cargos.map((c) => ({ ...c, montoArs: Number(c.montoArs), costoIaUsd: Number(c.costoIaUsd) })),
  };
}

/** Activa o desactiva una cuenta (accion de soporte; no borra nada). */
export async function cambiarActivo(rootId, id, activo) {
  if (Number(id) === Number(rootId)) throw new AppError("DATOS_INVALIDOS", "No puede desactivar su propia cuenta de operador.", 400);
  const [[u]] = await pool.query("SELECT es_admin FROM usuarios WHERE id = ?", [id]);
  if (!u) throw new AppError("NO_ENCONTRADO", "La cuenta no existe.", 404);
  if (u.es_admin) throw new AppError("DATOS_INVALIDOS", "No se desactiva una cuenta de operador desde el panel.", 400);
  await pool.query("UPDATE usuarios SET activo = ? WHERE id = ?", [activo ? 1 : 0, id]);
  // Desactivar tiene que echar en el acto: sin esto la cookie ya emitida
  // seguia sirviendo hasta que venciera.
  if (!activo) await cerrarSesionesDe(id);
  // Reactivar una cuenta con baja voluntaria en curso cancela esa baja (y lo avisa por correo).
  else await revertirSiCorresponde(id, rootId);
  return cuenta(id);
}

/**
 * Borrado definitivo pedido por el operador (soporte: la titular pide la baja,
 * o una prueba vencida que se decide borrar antes de tiempo). Exige que el
 * correo escrito coincida con el de la cuenta: es irreversible y no hay copia.
 */
export async function eliminarDefinitivamente(rootId, id, confirmacionEmail) {
  if (Number(id) === Number(rootId)) throw new AppError("DATOS_INVALIDOS", "No puede borrar su propia cuenta de operador.", 400);
  const [[u]] = await pool.query("SELECT id, email, es_admin FROM usuarios WHERE id = ?", [id]);
  if (!u) throw new AppError("NO_ENCONTRADO", "La cuenta no existe.", 404);
  if (u.es_admin) throw new AppError("DATOS_INVALIDOS", "No se borra una cuenta de operador desde el panel.", 400);
  if (String(confirmacionEmail || "").trim().toLowerCase() !== u.email.toLowerCase()) {
    throw new AppError("CONFIRMACION_INVALIDA", "Escriba el correo exacto de la cuenta para confirmar el borrado definitivo.", 400);
  }
  return eliminarCuenta(u.id, "operador");
}
