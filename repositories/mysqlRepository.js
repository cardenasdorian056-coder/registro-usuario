const crypto = require("crypto");
const { AsyncLocalStorage } = require("async_hooks");

const makeId = collection => `${collection.slice(0, 3)}-${crypto.randomBytes(4).toString("hex")}`;
const sessionContext = new AsyncLocalStorage();
const number = value => value === null || value === undefined ? value : Number(value);
const sqlDateTime = value => {
  if (!value) return value;
  if (typeof value === "string") {
    const sqlValue = value.match(/^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.(\d{1,3}))?$/);
    if (sqlValue) return `${sqlValue[1]} ${sqlValue[2]}.${(sqlValue[3] || "0").padEnd(3, "0")}`;
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return date.toISOString().slice(0, 23).replace("T", " ");
};

function createMySqlRepository(pool) {
  const query = async (sql, values = []) => {
    const connection = sessionContext.getStore();
    const [rows] = connection ? await connection.execute(sql, values) : await pool.execute(sql, values);
    return rows;
  };

  async function list(collection, filters = {}) {
    let rows;
    switch (collection) {
      case "users":
        rows = await query("SELECT id,name,email,cedula,phone,password_hash,role,active,photo FROM users");
        rows = rows.map(row => ({ ...row, passwordHash: row.password_hash, password_hash: undefined, active: Boolean(row.active) }));
        break;
      case "customers":
        rows = (await query("SELECT id,name,document,email,phone,active FROM customers"))
          .map(row => ({ ...row, cedula: row.document, active: Boolean(row.active) }));
        break;
      case "suppliers":
        rows = (await query("SELECT id,name,nit,email,phone,address,laboratory,active FROM suppliers"))
          .map(row => ({ ...row, active: Boolean(row.active) }));
        break;
      case "categories":
        rows = await query("SELECT id,code,name FROM categories ORDER BY name");
        break;
      case "products":
        rows = (await query(`SELECT p.id,p.code,p.barcode,p.name,p.description,c.name AS category,c.code AS categoryCode,p.supplier_id AS supplierId,
          p.purchase_price AS purchasePrice,p.sale_price AS salePrice,p.quantity,p.min_stock AS minStock,p.net_weight AS netWeight,
          p.entry_date AS entryDate,p.expiration_date AS expirationDate,p.active
          FROM products p JOIN categories c ON c.id=p.category_id`))
          .map(row => ({ ...row, purchasePrice: number(row.purchasePrice), salePrice: number(row.salePrice), quantity: number(row.quantity), minStock: number(row.minStock), active: Boolean(row.active) }));
        break;
      case "sales": {
        rows = (await query(`SELECT id,customer_id AS customerId,customer_name_snapshot AS customerName,
          customer_document_snapshot AS customerCedula,responsible_user_id AS responsibleId,
          responsible_name_snapshot AS responsibleName,total,sale_date AS date,status FROM sales`))
          .map(row => ({ ...row, total: number(row.total) }));
        const details = await query(`SELECT sale_id AS saleId,product_id AS productId,product_name_snapshot AS name,
          quantity,unit_price AS unitPrice,subtotal FROM sale_items ORDER BY id`);
        const bySale = new Map(rows.map(row => [row.id, row]));
        details.forEach(item => { const sale = bySale.get(item.saleId); if (sale) sale.items = [...(sale.items || []), { ...item, quantity: number(item.quantity), unitPrice: number(item.unitPrice), subtotal: number(item.subtotal) }]; });
        rows.forEach(row => { row.items ||= []; });
        break;
      }
      case "purchases": {
        rows = (await query(`SELECT id,supplier_id AS supplierId,supplier_name_snapshot AS supplierName,
          responsible_user_id AS responsibleId,responsible_name_snapshot AS responsibleName,total,
          purchase_date AS date,status FROM purchases`)).map(row => ({ ...row, total: number(row.total) }));
        const details = await query(`SELECT purchase_id AS purchaseId,product_id AS productId,product_name_snapshot AS name,
          quantity,unit_price AS unitPrice,subtotal FROM purchase_items ORDER BY id`);
        const byPurchase = new Map(rows.map(row => [row.id, row]));
        details.forEach(item => { const purchase = byPurchase.get(item.purchaseId); if (purchase) purchase.items = [...(purchase.items || []), { ...item, quantity: number(item.quantity), unitPrice: number(item.unitPrice), subtotal: number(item.subtotal) }]; });
        rows.forEach(row => { row.items ||= []; });
        break;
      }
      case "movements":
        rows = (await query(`SELECT m.id,m.product_id AS productId,m.product_name_snapshot AS productName,
          m.sale_id AS saleId,m.purchase_id AS purchaseId,m.movement_type AS type,m.quantity,
          m.occurred_at AS date,m.responsible_user_id AS responsibleId,
          m.responsible_name_snapshot AS responsible,m.reason FROM inventory_movements m`))
          .map(row => ({ ...row, quantity: number(row.quantity) }));
        break;
      case "appointments":
        rows = (await query(`SELECT id,customer_id AS customerId,customer_name AS customerName,professional,
          appointment_date AS date,DATE_FORMAT(appointment_time,'%H:%i') AS time,status,notes,
          created_by_user_id AS createdByUserId FROM appointments`));
        break;
      default: throw new Error(`Coleccion no soportada: ${collection}`);
    }
    if (filters.active !== undefined && collection !== "categories") rows = rows.filter(row => String(row.active) === String(filters.active));
    if (filters.category) rows = rows.filter(row => row.category === filters.category);
    if (filters.search) {
      const term = String(filters.search).toLowerCase();
      rows = rows.filter(row => JSON.stringify(row).toLowerCase().includes(term));
    }
    return rows;
  }

  async function get(collection, id) {
    if (collection === "products") {
      const lock = sessionContext.getStore() ? " FOR UPDATE" : "";
      const rows = await query(`SELECT p.id,p.code,p.barcode,p.name,p.description,c.name AS category,c.code AS categoryCode,p.supplier_id AS supplierId,
        p.purchase_price AS purchasePrice,p.sale_price AS salePrice,p.quantity,p.min_stock AS minStock,p.net_weight AS netWeight,
        p.entry_date AS entryDate,p.expiration_date AS expirationDate,p.active
        FROM products p JOIN categories c ON c.id=p.category_id WHERE p.id=?${lock}`, [id]);
      const row = rows[0];
      return row ? { ...row, purchasePrice: number(row.purchasePrice), salePrice: number(row.salePrice),
        quantity: number(row.quantity), minStock: number(row.minStock), active: Boolean(row.active) } : null;
    }
    const rows = await list(collection);
    return rows.find(row => row.id === id) || null;
  }

  async function add(collection, item) {
    const id = item.id || makeId(collection);
    switch (collection) {
      case "users":
        await query(`INSERT INTO users (id,name,email,cedula,phone,password_hash,role,active,photo)
          VALUES (?,?,?,?,?,?,?,?,?)`, [id,item.name,item.email,item.cedula,item.phone || null,item.passwordHash,item.role,item.active !== false,item.photo || null]);
        break;
      case "customers":
        await query(`INSERT INTO customers (id,name,document,email,phone,active) VALUES (?,?,?,?,?,?)`,
          [id,item.name,item.document || item.cedula,item.email || null,item.phone,item.active !== false]);
        break;
      case "suppliers":
        await query(`INSERT INTO suppliers (id,name,nit,email,phone,address,laboratory,active) VALUES (?,?,?,?,?,?,?,?)`,
          [id,item.name,item.nit,item.email || null,item.phone || null,item.address || null,item.laboratory || null,item.active !== false]);
        break;
      case "products": {
        const category = await query("SELECT id FROM categories WHERE name=?", [item.category]);
        if (!category[0]) throw Object.assign(new Error("La categoria seleccionada no existe"), { status: 409 });
        await query(`INSERT INTO products (id,code,barcode,name,description,category_id,supplier_id,purchase_price,sale_price,
          quantity,min_stock,net_weight,entry_date,expiration_date,active) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [id,item.code,item.barcode || null,item.name,item.description || null,category[0].id,item.supplierId || null,
            item.purchasePrice,item.salePrice,item.quantity,item.minStock,item.netWeight || null,item.entryDate || null,item.expirationDate || null,item.active !== false]);
        break;
      }
      case "sales":
        await query(`INSERT INTO sales (id,customer_id,customer_name_snapshot,customer_document_snapshot,responsible_user_id,
          responsible_name_snapshot,total,sale_date,status) VALUES (?,?,?,?,?,?,?,?,?)`,
          [id,item.customerId,item.customerName,item.customerCedula,item.responsibleId || null,item.responsibleName,item.total,sqlDateTime(item.date),item.status || "Activa"]);
        for (const detail of item.items || []) await query(`INSERT INTO sale_items
          (sale_id,product_id,product_name_snapshot,quantity,unit_price,subtotal) VALUES (?,?,?,?,?,?)`,
          [id,detail.productId,detail.name,detail.quantity,detail.unitPrice,detail.subtotal]);
        break;
      case "purchases":
        await query(`INSERT INTO purchases (id,supplier_id,supplier_name_snapshot,responsible_user_id,responsible_name_snapshot,
          total,purchase_date,status) VALUES (?,?,?,?,?,?,?,?)`,
          [id,item.supplierId,item.supplierName,item.responsibleId || null,item.responsibleName || null,item.total,sqlDateTime(item.date),item.status || "Activa"]);
        for (const detail of item.items || []) await query(`INSERT INTO purchase_items
          (purchase_id,product_id,product_name_snapshot,quantity,unit_price,subtotal) VALUES (?,?,?,?,?,?)`,
          [id,detail.productId,detail.name,detail.quantity,detail.unitPrice,detail.subtotal]);
        break;
      case "movements":
        await query(`INSERT INTO inventory_movements (id,product_id,product_name_snapshot,sale_id,purchase_id,movement_type,
          quantity,occurred_at,responsible_user_id,responsible_name_snapshot,reason) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
          [id,item.productId,item.productName,item.saleId || null,item.purchaseId || null,item.type,item.quantity,sqlDateTime(item.date),
            item.responsibleId || null,item.responsible || null,item.reason || null]);
        break;
      case "appointments":
        await query(`INSERT INTO appointments (id,customer_id,customer_name,professional,appointment_date,appointment_time,status,notes,created_by_user_id)
          VALUES (?,?,?,?,?,?,?,?,?)`, [id,item.customerId || null,item.customerName,item.professional,item.date,item.time,item.status || "Pendiente",item.notes || null,item.createdByUserId || null]);
        break;
      default: throw new Error(`No se puede agregar a la coleccion: ${collection}`);
    }
    return get(collection, id);
  }

  async function update(collection, id, changes) {
    const current = await get(collection, id);
    if (!current) return null;
    const row = { ...current, ...changes };
    switch (collection) {
      case "users":
        await query(`UPDATE users SET name=?,email=?,cedula=?,phone=?,role=?,active=?,photo=? WHERE id=?`,
          [row.name,row.email,row.cedula,row.phone || null,row.role,row.active,row.photo || null,id]);
        break;
      case "customers":
        await query(`UPDATE customers SET name=?,document=?,email=?,phone=?,active=? WHERE id=?`,
          [row.name,row.document || row.cedula,row.email || null,row.phone,row.active,id]);
        break;
      case "suppliers":
        await query(`UPDATE suppliers SET name=?,nit=?,email=?,phone=?,address=?,laboratory=?,active=? WHERE id=?`,
          [row.name,row.nit,row.email || null,row.phone || null,row.address || null,row.laboratory || null,row.active,id]);
        break;
      case "products": {
        const category = await query("SELECT id FROM categories WHERE name=?", [row.category]);
        if (!category[0]) throw Object.assign(new Error("La categoria seleccionada no existe"), { status: 409 });
        await query(`UPDATE products SET code=?,barcode=?,name=?,description=?,category_id=?,supplier_id=?,purchase_price=?,sale_price=?,
          quantity=?,min_stock=?,net_weight=?,entry_date=?,expiration_date=?,active=? WHERE id=?`,
          [row.code,row.barcode || null,row.name,row.description || null,category[0].id,row.supplierId || null,row.purchasePrice,row.salePrice,
            row.quantity,row.minStock,row.netWeight || null,row.entryDate || null,row.expirationDate || null,row.active,id]);
        break;
      }
      case "sales":
        await query(`UPDATE sales SET customer_id=?,customer_name_snapshot=?,customer_document_snapshot=?,responsible_user_id=?,
          responsible_name_snapshot=?,total=?,sale_date=?,status=? WHERE id=?`,
          [row.customerId,row.customerName,row.customerCedula,row.responsibleId || null,row.responsibleName,row.total,sqlDateTime(row.date),row.status,id]);
        if (changes.items) {
          await query("DELETE FROM sale_items WHERE sale_id=?", [id]);
          for (const detail of row.items) await query(`INSERT INTO sale_items
            (sale_id,product_id,product_name_snapshot,quantity,unit_price,subtotal) VALUES (?,?,?,?,?,?)`,
            [id,detail.productId,detail.name,detail.quantity,detail.unitPrice,detail.subtotal]);
        }
        break;
      case "purchases":
        await query(`UPDATE purchases SET supplier_id=?,supplier_name_snapshot=?,responsible_user_id=?,responsible_name_snapshot=?,
          total=?,purchase_date=?,status=? WHERE id=?`,
          [row.supplierId,row.supplierName,row.responsibleId || null,row.responsibleName || null,row.total,sqlDateTime(row.date),row.status,id]);
        if (changes.items) {
          await query("DELETE FROM purchase_items WHERE purchase_id=?", [id]);
          for (const detail of row.items) await query(`INSERT INTO purchase_items
            (purchase_id,product_id,product_name_snapshot,quantity,unit_price,subtotal) VALUES (?,?,?,?,?,?)`,
            [id,detail.productId,detail.name,detail.quantity,detail.unitPrice,detail.subtotal]);
        }
        break;
      case "appointments":
        await query(`UPDATE appointments SET customer_id=?,customer_name=?,professional=?,appointment_date=?,appointment_time=?,status=?,notes=? WHERE id=?`,
          [row.customerId || null,row.customerName,row.professional,row.date,row.time,row.status,row.notes || null,id]);
        break;
      default: throw new Error(`No se puede actualizar la coleccion: ${collection}`);
    }
    return get(collection, id);
  }

  async function remove(collection, id) {
    if (collection !== "appointments") throw new Error(`No se puede eliminar de la coleccion: ${collection}`);
    const result = await query("DELETE FROM appointments WHERE id=?", [id]);
    return result.affectedRows > 0;
  }

  return {
    driver: "mariadb",
    async init() {
      await query("SELECT 1");
      let codeColumn = await query("SELECT IS_NULLABLE AS isNullable FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='categories' AND column_name='code'");
      if (!codeColumn.length) {
        await pool.query("ALTER TABLE categories ADD COLUMN code VARCHAR(60) NULL AFTER id");
        codeColumn = await query("SELECT IS_NULLABLE AS isNullable FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='categories' AND column_name='code'");
      }
      await query("UPDATE categories SET code=UPPER(id) WHERE code IS NULL OR code=''");
      if (codeColumn[0]?.isNullable === "YES") await pool.query("ALTER TABLE categories MODIFY code VARCHAR(60) NOT NULL");
      const codeIndex = await query("SELECT index_name FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='categories' AND index_name='uq_categories_code'");
      if (!codeIndex.length) await pool.query("ALTER TABLE categories ADD CONSTRAINT uq_categories_code UNIQUE (code)");
    },
    list,
    get,
    add,
    update,
    remove,
    async addCategory(code, name) {
      await query("INSERT INTO categories (id,code,name) VALUES (?,?,?)", [makeId("categories"),code,name]);
      return { code, name };
    },
    async updateCategory(oldName,code,newName) {
      const result = await query("UPDATE categories SET code=?,name=? WHERE name=?", [code,newName,oldName]);
      return result.affectedRows ? { code, name: newName } : null;
    },
    async removeCategory(name) {
      const linked = await query(`SELECT p.id FROM products p JOIN categories c ON c.id=p.category_id
        WHERE c.name=? LIMIT 1`, [name]);
      if (linked.length) return false;
      const result = await query("DELETE FROM categories WHERE name=?", [name]);
      return result.affectedRows > 0;
    },
    async findUserByEmail(email) {
      const rows = await query("SELECT id,name,email,cedula,phone,password_hash,role,active,photo FROM users WHERE LOWER(email)=LOWER(?) LIMIT 1", [email]);
      const row = rows[0];
      return row ? { ...row, passwordHash: row.password_hash, password_hash: undefined, active: Boolean(row.active) } : null;
    },
    async createSession(userId) {
      const token = `ses-${crypto.randomBytes(32).toString("hex")}`;
      const tokenHash = crypto.createHash("sha256").update(token).digest();
      await query("INSERT INTO sessions (user_id,token_hash) VALUES (?,?)", [userId,tokenHash]);
      return token;
    },
    async getSession(token) {
      const tokenHash = crypto.createHash("sha256").update(String(token)).digest();
      const rows = await query(`SELECT u.id,u.name,u.email,u.cedula,u.phone,u.role,u.active,u.photo
        FROM sessions s JOIN users u ON u.id=s.user_id
        WHERE s.token_hash=? AND s.revoked_at IS NULL AND (s.expires_at IS NULL OR s.expires_at>CURRENT_TIMESTAMP(3)) LIMIT 1`, [tokenHash]);
      return rows[0] ? { ...rows[0], active: Boolean(rows[0].active) } : null;
    },
    async deleteSession(token) {
      const tokenHash = crypto.createHash("sha256").update(String(token)).digest();
      await query("DELETE FROM sessions WHERE token_hash=?", [tokenHash]);
    },
    async transaction(work) {
      if (sessionContext.getStore()) return work();
      const connection = await pool.getConnection();
      try {
        await connection.beginTransaction();
        const result = await sessionContext.run(connection, work);
        await connection.commit();
        return result;
      } catch (error) {
        await connection.rollback();
        throw error;
      } finally { connection.release(); }
    }
  };
}

module.exports = { createMySqlRepository };
