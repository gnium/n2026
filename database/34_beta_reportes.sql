-- =====================================================================
-- NOTARIUS 2026 - Panel BETA
--
-- Mientras la app este en beta, las escribanias pueden reportar errores
-- (bug) y pedir funcionalidades (pedido). Cada reporte nuevo dispara un
-- correo al equipo de Doy Fe. Igual que soporte: texto libre, sin datos
-- de clientes ni de expedientes.
-- =====================================================================
USE notarius;
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS beta_reportes (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id   INT UNSIGNED    NOT NULL,
  tipo         ENUM('bug','pedido') NOT NULL,
  titulo       VARCHAR(200)    NOT NULL,
  descripcion  TEXT            NOT NULL,
  estado       ENUM('nuevo','en_curso','resuelto','descartado') NOT NULL DEFAULT 'nuevo',
  creado_en    TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_beta_usuario (usuario_id, creado_en),
  CONSTRAINT fk_beta_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
