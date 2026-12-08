import { Router } from "express";
import { registrar, quitar } from "../services/push.js";

export const rutasDispositivos = Router();

/** POST /api/devices {token, plataforma} */
rutasDispositivos.post("/", async (req, res, next) => {
  try {
    await registrar(req.usuario.id, req.body || {});
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});

/** DELETE /api/devices {token} */
rutasDispositivos.delete("/", async (req, res, next) => {
  try {
    await quitar(req.usuario.id, req.body?.token);
    res.status(204).end();
  } catch (e) {
    next(e);
  }
});
