-- Drogueria Don Marcos
-- Esquema compatible con MariaDB 10.4+ de XAMPP y MySQL 8.0.16+.
-- Crea el esquema y registros demostrativos para el repositorio MySQL/MariaDB.

CREATE DATABASE IF NOT EXISTS drogueria_don_marcos
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE drogueria_don_marcos;

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS users (
  id VARCHAR(40) NOT NULL,
  name VARCHAR(160) NOT NULL,
  email VARCHAR(254) NOT NULL,
  cedula VARCHAR(40) NOT NULL,
  phone VARCHAR(40) NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('Administrador', 'Empleado', 'Enfermera', 'Cliente') NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  photo MEDIUMTEXT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT uq_users_email UNIQUE (email),
  CONSTRAINT uq_users_cedula UNIQUE (cedula),
  INDEX idx_users_role_active (role, active)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS customers (
  id VARCHAR(40) NOT NULL,
  name VARCHAR(160) NOT NULL,
  document VARCHAR(40) NOT NULL,
  email VARCHAR(254) NULL,
  phone VARCHAR(40) NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT uq_customers_document UNIQUE (document),
  INDEX idx_customers_name (name),
  INDEX idx_customers_active (active)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS suppliers (
  id VARCHAR(40) NOT NULL,
  name VARCHAR(160) NOT NULL,
  nit VARCHAR(40) NOT NULL,
  email VARCHAR(254) NULL,
  phone VARCHAR(40) NULL,
  address VARCHAR(255) NULL,
  laboratory VARCHAR(160) NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT uq_suppliers_nit UNIQUE (nit),
  INDEX idx_suppliers_name (name),
  INDEX idx_suppliers_active (active)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS categories (
  id VARCHAR(40) NOT NULL,
  code VARCHAR(60) NOT NULL,
  name VARCHAR(120) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT uq_categories_code UNIQUE (code),
  CONSTRAINT uq_categories_name UNIQUE (name)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS products (
  id VARCHAR(40) NOT NULL,
  code VARCHAR(100) NOT NULL,
  barcode VARCHAR(100) NULL,
  name VARCHAR(180) NOT NULL,
  description TEXT NULL,
  category_id VARCHAR(40) NOT NULL,
  supplier_id VARCHAR(40) NULL,
  purchase_price DECIMAL(13,2) NOT NULL DEFAULT 0.00,
  sale_price DECIMAL(13,2) NOT NULL DEFAULT 0.00,
  quantity INT UNSIGNED NOT NULL DEFAULT 0,
  min_stock INT UNSIGNED NOT NULL DEFAULT 0,
  net_weight VARCHAR(80) NULL,
  entry_date DATE NULL,
  expiration_date DATE NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT uq_products_code UNIQUE (code),
  CONSTRAINT uq_products_barcode UNIQUE (barcode),
  CONSTRAINT fk_products_category FOREIGN KEY (category_id)
    REFERENCES categories (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_products_supplier FOREIGN KEY (supplier_id)
    REFERENCES suppliers (id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT chk_products_purchase_price CHECK (purchase_price >= 0),
  CONSTRAINT chk_products_sale_price CHECK (sale_price >= 0),
  CONSTRAINT chk_products_dates CHECK (expiration_date IS NULL OR entry_date IS NULL OR expiration_date >= entry_date),
  INDEX idx_products_name (name),
  INDEX idx_products_category_active (category_id, active),
  INDEX idx_products_expiration (expiration_date),
  INDEX idx_products_stock (quantity, min_stock)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sales (
  id VARCHAR(40) NOT NULL,
  invoice_number BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  customer_id VARCHAR(40) NOT NULL,
  customer_name_snapshot VARCHAR(160) NOT NULL,
  customer_document_snapshot VARCHAR(40) NOT NULL,
  responsible_user_id VARCHAR(40) NULL,
  responsible_name_snapshot VARCHAR(160) NOT NULL,
  total DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  sale_date DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  status ENUM('Activa', 'Anulada') NOT NULL DEFAULT 'Activa',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT uq_sales_invoice_number UNIQUE (invoice_number),
  CONSTRAINT fk_sales_customer FOREIGN KEY (customer_id)
    REFERENCES customers (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_sales_responsible FOREIGN KEY (responsible_user_id)
    REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT chk_sales_total CHECK (total >= 0),
  INDEX idx_sales_date_status (sale_date, status),
  INDEX idx_sales_customer_date (customer_id, sale_date),
  INDEX idx_sales_responsible_date (responsible_user_id, sale_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sale_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  sale_id VARCHAR(40) NOT NULL,
  product_id VARCHAR(40) NOT NULL,
  product_name_snapshot VARCHAR(180) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_price DECIMAL(13,2) NOT NULL,
  subtotal DECIMAL(15,2) NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_sale_items_sale FOREIGN KEY (sale_id)
    REFERENCES sales (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_sale_items_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_sale_items_quantity CHECK (quantity > 0),
  CONSTRAINT chk_sale_items_unit_price CHECK (unit_price >= 0),
  CONSTRAINT chk_sale_items_subtotal CHECK (subtotal >= 0),
  INDEX idx_sale_items_product (product_id, sale_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS purchases (
  id VARCHAR(40) NOT NULL,
  supplier_id VARCHAR(40) NOT NULL,
  supplier_name_snapshot VARCHAR(160) NOT NULL,
  responsible_user_id VARCHAR(40) NULL,
  responsible_name_snapshot VARCHAR(160) NULL,
  total DECIMAL(15,2) NOT NULL DEFAULT 0.00,
  purchase_date DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  status ENUM('Activa', 'Anulada') NOT NULL DEFAULT 'Activa',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_purchases_supplier FOREIGN KEY (supplier_id)
    REFERENCES suppliers (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_purchases_responsible FOREIGN KEY (responsible_user_id)
    REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT chk_purchases_total CHECK (total >= 0),
  INDEX idx_purchases_date_status (purchase_date, status),
  INDEX idx_purchases_supplier_date (supplier_id, purchase_date)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS purchase_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  purchase_id VARCHAR(40) NOT NULL,
  product_id VARCHAR(40) NOT NULL,
  product_name_snapshot VARCHAR(180) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_price DECIMAL(13,2) NOT NULL,
  subtotal DECIMAL(15,2) NOT NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_purchase_items_purchase FOREIGN KEY (purchase_id)
    REFERENCES purchases (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_purchase_items_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_purchase_items_quantity CHECK (quantity > 0),
  CONSTRAINT chk_purchase_items_unit_price CHECK (unit_price >= 0),
  CONSTRAINT chk_purchase_items_subtotal CHECK (subtotal >= 0),
  INDEX idx_purchase_items_product (product_id, purchase_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS inventory_movements (
  id VARCHAR(40) NOT NULL,
  product_id VARCHAR(40) NOT NULL,
  product_name_snapshot VARCHAR(180) NOT NULL,
  sale_id VARCHAR(40) NULL,
  purchase_id VARCHAR(40) NULL,
  movement_type ENUM('Entrada', 'Salida', 'Ajuste') NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  occurred_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  responsible_user_id VARCHAR(40) NULL,
  responsible_name_snapshot VARCHAR(160) NULL,
  reason VARCHAR(500) NULL,
  PRIMARY KEY (id),
  CONSTRAINT fk_movements_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_movements_sale FOREIGN KEY (sale_id)
    REFERENCES sales (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_movements_purchase FOREIGN KEY (purchase_id)
    REFERENCES purchases (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_movements_responsible FOREIGN KEY (responsible_user_id)
    REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT chk_movements_quantity CHECK (quantity > 0),
  INDEX idx_movements_product_date (product_id, occurred_at),
  INDEX idx_movements_sale (sale_id),
  INDEX idx_movements_purchase (purchase_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS appointments (
  id VARCHAR(40) NOT NULL,
  customer_id VARCHAR(40) NULL,
  customer_name VARCHAR(160) NOT NULL,
  professional VARCHAR(160) NOT NULL,
  appointment_date DATE NOT NULL,
  appointment_time TIME NOT NULL,
  status ENUM('Pendiente', 'Confirmada', 'Atendida', 'Cancelada') NOT NULL DEFAULT 'Pendiente',
  notes TEXT NULL,
  created_by_user_id VARCHAR(40) NULL,
  active_professional VARCHAR(160) GENERATED ALWAYS AS
    (CASE WHEN status = 'Cancelada' THEN NULL ELSE LOWER(TRIM(professional)) END) STORED,
  active_date DATE GENERATED ALWAYS AS
    (CASE WHEN status = 'Cancelada' THEN NULL ELSE appointment_date END) STORED,
  active_time TIME GENERATED ALWAYS AS
    (CASE WHEN status = 'Cancelada' THEN NULL ELSE appointment_time END) STORED,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (id),
  CONSTRAINT fk_appointments_customer FOREIGN KEY (customer_id)
    REFERENCES customers (id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_appointments_created_by FOREIGN KEY (created_by_user_id)
    REFERENCES users (id) ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT uq_appointments_active_slot UNIQUE (active_professional, active_date, active_time),
  INDEX idx_appointments_date_status (appointment_date, status),
  INDEX idx_appointments_professional_date (professional, appointment_date)
) ENGINE=InnoDB;

-- Las sesiones se guardan por hash SHA-256 del token, nunca por el token bearer original.
-- El repositorio MySQL futuro debe hacer este hash al crear/buscar sesiones.
CREATE TABLE IF NOT EXISTS sessions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id VARCHAR(40) NOT NULL,
  token_hash BINARY(32) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  expires_at DATETIME(3) NULL,
  revoked_at DATETIME(3) NULL,
  PRIMARY KEY (id),
  CONSTRAINT uq_sessions_token_hash UNIQUE (token_hash),
  CONSTRAINT fk_sessions_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON UPDATE CASCADE ON DELETE CASCADE,
  INDEX idx_sessions_user_active (user_id, revoked_at, expires_at)
) ENGINE=InnoDB;

-- Semillas demostrativas. La contraseña de las cuatro cuentas es Demo123* (bcrypt cost 10).
INSERT IGNORE INTO categories (id, code, name) VALUES
  ('cat-001', 'CAT-001', 'Medicamentos'),
  ('cat-002', 'CAT-002', 'Vitaminas'),
  ('cat-003', 'CAT-003', 'Cuidado personal'),
  ('cat-004', 'CAT-004', 'Optica'),
  ('cat-005', 'CAT-005', 'Primeros auxilios');

INSERT IGNORE INTO users (id, name, email, cedula, password_hash, role, active) VALUES
  ('usr-admin', 'Administrador demostracion', 'admin@donmarcos.demo', '1000000001', '$2b$10$Zcv3h05LkAsKmqpbStSD6OgBZbRsHUXcMTDVv.Y7ZPInmZ69nGbWa', 'Administrador', TRUE),
  ('usr-employee', 'Empleado demostracion', 'empleado@donmarcos.demo', '1000000002', '$2b$10$Zcv3h05LkAsKmqpbStSD6OgBZbRsHUXcMTDVv.Y7ZPInmZ69nGbWa', 'Empleado', TRUE),
  ('usr-nurse', 'Enfermera demostracion', 'enfermera@donmarcos.demo', '1000000003', '$2b$10$Zcv3h05LkAsKmqpbStSD6OgBZbRsHUXcMTDVv.Y7ZPInmZ69nGbWa', 'Enfermera', TRUE),
  ('usr-client', 'Cliente demostracion', 'cliente@donmarcos.demo', '1000000004', '$2b$10$Zcv3h05LkAsKmqpbStSD6OgBZbRsHUXcMTDVv.Y7ZPInmZ69nGbWa', 'Cliente', TRUE);

INSERT IGNORE INTO suppliers (id, name, nit, email, phone, address, laboratory, active) VALUES
  ('sup-1', 'Proveedor demostrativo 1', '900000001', 'proveedor1@demo.local', '3000000001', 'Direccion demostrativa', 'Laboratorio demostrativo', TRUE);

INSERT IGNORE INTO customers (id, name, document, email, phone, active) VALUES
  ('cus-1', 'Cliente demostracion', '1000000000', 'cliente@donmarcos.demo', '3000000000', TRUE);

INSERT IGNORE INTO products (
  id, code, name, description, category_id, supplier_id,
  purchase_price, sale_price, quantity, min_stock, net_weight,
  entry_date, expiration_date, active
) VALUES
  ('prd-1', 'MED-001', 'Acetaminofen demostrativo', 'Producto de prueba', 'cat-001', 'sup-1', 3000, 5000, 25, 5, '500 mg', '2026-11-01', '2027-06-30', TRUE),
  ('prd-2', 'OPT-001', 'Gafas demostrativas', 'Producto de prueba para optica', 'cat-004', 'sup-1', 40000, 65000, 3, 4, '1 unidad', '2026-11-01', NULL, TRUE);
