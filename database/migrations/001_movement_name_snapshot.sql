-- Ejecutar una sola vez en bases existentes que se crearon con el schema.sql anterior.
-- MariaDB 10.4 permite ADD COLUMN IF NOT EXISTS.
ALTER TABLE inventory_movements
  ADD COLUMN IF NOT EXISTS product_name_snapshot VARCHAR(180) NULL AFTER product_id;

UPDATE inventory_movements AS movement
JOIN products AS product ON product.id = movement.product_id
SET movement.product_name_snapshot = product.name
WHERE movement.product_name_snapshot IS NULL OR movement.product_name_snapshot = '';

ALTER TABLE inventory_movements
  MODIFY product_name_snapshot VARCHAR(180) NOT NULL;
