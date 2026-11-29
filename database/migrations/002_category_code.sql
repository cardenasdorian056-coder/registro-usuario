-- Ejecutar una sola vez sobre instalaciones creadas antes del campo de codigo.
USE drogueria_don_marcos;

ALTER TABLE categories ADD COLUMN code VARCHAR(60) NULL AFTER id;
UPDATE categories SET code = UPPER(id) WHERE code IS NULL OR code = '';
ALTER TABLE categories MODIFY code VARCHAR(60) NOT NULL;
ALTER TABLE categories ADD CONSTRAINT uq_categories_code UNIQUE (code);
