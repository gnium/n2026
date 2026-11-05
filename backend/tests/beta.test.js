/**
 * Panel BETA: el asunto del correo que avisa cada reporte nuevo.
 */
import { describe, it, expect } from "vitest";
import { asuntoCorreo } from "../src/services/beta.js";

describe("asuntoCorreo", () => {
  it("marca los errores como [BUG]", () => {
    expect(asuntoCorreo("bug", "No baja el Word")).toBe("[DOY FE][BUG] No baja el Word");
  });

  it("marca los pedidos como [PEDIDO]", () => {
    expect(asuntoCorreo("pedido", "Filtrar agenda")).toBe("[DOY FE][PEDIDO] Filtrar agenda");
  });

  it("no deja saltos de linea en el encabezado", () => {
    expect(asuntoCorreo("bug", "uno\r\ndos\n")).toBe("[DOY FE][BUG] uno dos");
  });
});
