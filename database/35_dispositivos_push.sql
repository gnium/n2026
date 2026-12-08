-- =====================================================================
-- NOTARIUS 2026 - Dispositivos de la app movil (notificaciones push)
--
-- La app movil registra su token de Expo Push al iniciar sesion y lo
-- borra al salir. Solo se guarda el token y la plataforma: los avisos
-- push llevan un titulo y un texto corto, nunca datos de requirentes.
-- =====================================================================
USE notarius;
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS dispositivos_push (
  id            BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  usuario_id    INT UNSIGNED    NOT NULL,
  token         VARCHAR(255)    NOT NULL,
  plataforma    ENUM('ios','android') NOT NULL,
  creado_en     TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY ux_push_token (token),
  KEY ix_push_usuario (usuario_id),
  CONSTRAINT fk_push_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
