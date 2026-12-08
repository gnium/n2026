-- =====================================================================
-- NOTARIUS 2026 - Baja de cuenta pedida por la propia persona
--
-- La baja es logica durante 30 dias: la cuenta queda desactivada (no se
-- puede ingresar, se cierran todas las sesiones y se cancela la
-- suscripcion), pero los datos se conservan por si fue un error. Pasado el
-- plazo, el borrado es definitivo (services/bajaCuenta.js), igual que una
-- prueba vencida. Mientras tanto, soporte puede revertirla reactivando la
-- cuenta. Cada paso se informa por correo a la cuenta y al equipo de Doy Fe.
--
-- Idempotente y sin DELIMITER: el migrador de la app (config/migrador.js)
-- parte por ";" + salto de linea y descarta las sentencias que empiezan con
-- un comentario, asi que no hay comentarios entre sentencias.
-- =====================================================================
USE notarius;
SET NAMES utf8mb4;

SET @sql_col = IF(
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'usuarios' AND column_name = 'baja_solicitada_en') = 0,
  'ALTER TABLE usuarios ADD COLUMN `baja_solicitada_en` DATETIME NULL',
  'SELECT 1');
PREPARE stmt_col FROM @sql_col;
EXECUTE stmt_col;
DEALLOCATE PREPARE stmt_col;

SET @sql_col = IF(
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'usuarios' AND column_name = 'baja_definitiva_en') = 0,
  'ALTER TABLE usuarios ADD COLUMN `baja_definitiva_en` DATE NULL',
  'SELECT 1');
PREPARE stmt_col FROM @sql_col;
EXECUTE stmt_col;
DEALLOCATE PREPARE stmt_col;

SET @sql_col = IF(
  (SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = 'usuarios' AND column_name = 'baja_aviso_enviado') = 0,
  'ALTER TABLE usuarios ADD COLUMN `baja_aviso_enviado` TINYINT(1) NOT NULL DEFAULT 0',
  'SELECT 1');
PREPARE stmt_col FROM @sql_col;
EXECUTE stmt_col;
DEALLOCATE PREPARE stmt_col;
