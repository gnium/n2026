/**
 * Rutas del panel BETA (errores y pedidos de funcionalidades).
 * Se montan en /api/beta con requerirAuth.
 */
import { Router } from "express";
import * as svc from "../services/beta.js";
import { limitar } from "../middleware/limitador.js";

const manejar = (fn) => async (req, res, next) => {
  try {
    await fn(req, res);
  } catch (e) {
    next(e);
  }
};

// Cada reporte manda un correo: tope por usuario para no inundar la casilla.
const limiteCrear = limitar({
  maximo: 20,
  ventanaMs: 60 * 60 * 1000,
  clave: (req) => req.usuario.id,
  mensaje: "Envió muchos reportes seguidos. Espere un rato y vuelva a probar.",
});

export const rutasBeta = Router();

rutasBeta.get("/", manejar(async (req, res) => res.json(await svc.listarMios(req.usuario.id))));
rutasBeta.post("/", limiteCrear, manejar(async (req, res) => res.status(201).json(await svc.crear(req.usuario.id, req.body || {}))));
