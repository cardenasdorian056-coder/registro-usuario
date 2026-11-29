const bcrypt = require("bcryptjs");
const { validateUser, validateProduct, assert, isEmail, isPassword } = require("../validators/validators");

function normalizeDate(value, message = "La fecha no es valida") {
  if (value === undefined || value === null || value === "") return new Date().toISOString();
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) assert(isValidDateOnly(value), message);
  const date = new Date(value);
  assert(Number.isFinite(date.getTime()), message);
  return date.toISOString();
}

function isValidDateOnly(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function createBusinessService(repository) {
  const publicUser = (u) => u ? ({ id: u.id, name: u.name, email: u.email, cedula: u.cedula || null, phone: u.phone || null, role: u.role, active: u.active, photo: u.photo || null }) : null;
  const transaction = work => typeof repository.transaction === "function" ? repository.transaction(work) : work();
  const createProductRecord = async data => {
    validateProduct(data);
    assert(!(await repository.list("products")).some(p => p.code.toLowerCase() === data.code.toLowerCase()), "El codigo de producto ya existe");
    if (data.barcode) assert(!(await repository.list("products")).some(p => p.barcode === data.barcode), "El codigo de barras ya esta registrado", 409);
    const category = (await repository.list("categories")).find(item => item.name === data.category);
    assert(category, "La categoria seleccionada no existe", 409);
    if (data.supplierId) {
      const supplier = await repository.get("suppliers", data.supplierId);
      assert(supplier && supplier.active, "El proveedor seleccionado no existe o esta inactivo", 409);
    }
    return repository.add("products", { ...data, categoryCode: category.code, purchasePrice: Number(data.purchasePrice), salePrice: Number(data.salePrice), quantity: Number(data.quantity), minStock: Number(data.minStock), active: data.active !== false });
  };

  return {
    publicUser,
    async login(email, password) {
      assert(isEmail(email), "Ingrese un correo electronico valido");
      assert(typeof password === "string" && password.length > 0, "La contrasena es obligatoria");
      const user = await repository.findUserByEmail(email);
      assert(user && user.active, "Credenciales incorrectas", 401);
      assert(await bcrypt.compare(password, user.passwordHash), "Credenciales incorrectas", 401);
      assert(user.role !== "Cliente", "Los clientes no necesitan iniciar sesion; consulta el horario publico de citas", 403);
      return { token: await repository.createSession(user.id), user: publicUser(user) };
    },
    async createUser(data) {
      validateUser(data); assert(isPassword(data.password), "La contrasena debe tener 8 caracteres, letras y numeros");
      assert(!await repository.findUserByEmail(data.email), "El correo ya esta registrado");
      assert(!(await repository.list("users")).some(user => user.cedula === String(data.cedula).trim()), "La cedula ya esta registrada", 409);
      const passwordHash = await bcrypt.hash(data.password, 10);
      assert(!await repository.findUserByEmail(data.email), "El correo ya esta registrado");
      assert(!(await repository.list("users")).some(user => user.cedula === String(data.cedula).trim()), "La cedula ya esta registrada", 409);
      return publicUser(await repository.add("users", { name: data.name, email: data.email, cedula: String(data.cedula).trim(), phone: data.phone || null, role: data.role, photo: data.photo || null, active: data.active !== false, passwordHash }));
    },
    async updateUser(id, data) {
      const user = await repository.get("users", id); assert(user, "Usuario no encontrado", 404);
      validateUser({ name: data.name ?? user.name, email: data.email ?? user.email, cedula: data.cedula ?? user.cedula, role: data.role ?? user.role, photo: data.photo ?? user.photo });
      assert(!(await repository.list("users")).some(u => u.id !== id && u.email.toLowerCase() === String(data.email ?? user.email).toLowerCase()), "El correo ya esta registrado");
      const cedula = String(data.cedula ?? user.cedula ?? "").trim();
      assert(cedula, "El numero de cedula es obligatorio");
      assert(!(await repository.list("users")).some(u => u.id !== id && u.cedula === cedula), "La cedula ya esta registrada", 409);
      const changes = {};
      ["name", "email", "cedula", "phone", "role", "active", "photo"].forEach(key => { if (data[key] !== undefined) changes[key] = data[key]; });
      changes.cedula = cedula;
      return publicUser(await repository.update("users", id, changes));
    },
    async createProduct(data) { return createProductRecord(data); },
    async updateProduct(id, data) {
      const product = await repository.get("products", id); assert(product, "Producto no encontrado", 404);
      const merged = { ...product, ...data };
      validateProduct(merged);
      const category = (await repository.list("categories")).find(item => item.name === merged.category);
      assert(category, "La categoria seleccionada no existe", 409);
      merged.categoryCode = category.code;
      assert(!(await repository.list("products")).some(p => p.id !== id && p.code.toLowerCase() === String(merged.code).toLowerCase()), "El codigo de producto ya existe");
      if (merged.barcode) assert(!(await repository.list("products")).some(p => p.id !== id && p.barcode === merged.barcode), "El codigo de barras ya esta registrado", 409);
      if (merged.supplierId) {
        const supplier = await repository.get("suppliers", merged.supplierId);
        assert(supplier && supplier.active, "El proveedor seleccionado no existe o esta inactivo", 409);
      }
      return repository.update("products", id, merged);
    },
    async createPurchase(data, user) {
      return transaction(async () => {
      const supplier = await repository.get("suppliers", data.supplierId);
      assert(supplier && supplier.active, "Proveedor no encontrado o inactivo", 404);
      assert(Array.isArray(data.items) && data.items.length > 0, "Debe agregar al menos un producto");
      let total = 0;
      const prepared = [];
      for (const item of data.items) {
        let product;
        if (item.newProduct) {
          assert(!item.productId, "Indica un producto existente o los datos de un producto nuevo");
          product = await createProductRecord({ ...item.newProduct, supplierId: data.supplierId, quantity: 0, active: true });
        } else {
          product = await repository.get("products", item.productId);
        }
        assert(product && product.active, "Producto no encontrado o inactivo", 404);
        assert(Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0, "Cantidad de compra invalida");
        const quantity = Number(item.quantity);
        const subtotal = quantity * Number(product.purchasePrice);
        total += subtotal;
        prepared.push({ productId: product.id, name: product.name, quantity, unitPrice: product.purchasePrice, subtotal });
      }
      const date = normalizeDate(data.date);
      const purchase = await repository.add("purchases", { supplierId: data.supplierId, supplierName: supplier.name, items: prepared, total, date, status: "Activa", responsibleId: user.id, responsibleName: user.name });
      for (const item of prepared) {
        const product = await repository.get("products", item.productId);
        await repository.update("products", item.productId, { quantity: product.quantity + item.quantity });
        await repository.add("movements", { purchaseId: purchase.id, productId: item.productId, productName: item.name, type: "Entrada", quantity: item.quantity, date, responsibleId: user.id, responsible: user.name, reason: data.reason || "Compra registrada" });
      }
      return purchase;
      });
    },
    async createSale(data, user) {
      return transaction(async () => {
      assert(Array.isArray(data.items) && data.items.length > 0, "Debe agregar al menos un producto");
      let customer = data.customerId ? await repository.get("customers", data.customerId) : null;
      if (data.customerId) assert(customer && customer.active, "Cliente no encontrado o inactivo", 404);
      else {
        assert(data.customer && typeof data.customer.name === "string" && data.customer.name.trim(), "El nombre del cliente es obligatorio");
        assert(typeof data.customer.cedula === "string" && data.customer.cedula.trim(), "La cedula del cliente es obligatoria");
        assert(typeof data.customer.phone === "string" && data.customer.phone.trim(), "El telefono del cliente es obligatorio");
        assert(!data.customer.email || isEmail(data.customer.email), "Correo del cliente invalido");
        assert(!(await repository.list("customers")).some(row => String(row.document || row.cedula) === data.customer.cedula.trim()), "Ya existe un cliente con esa cedula", 409);
      }
      let total = 0;
      const quantities = new Map();
      data.items.forEach(item => {
        assert(Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0, "Cantidad de venta invalida");
        quantities.set(item.productId, (quantities.get(item.productId) || 0) + Number(item.quantity));
      });
      const prepared = [];
      for (const [productId, quantity] of quantities) {
        const product = await repository.get("products", productId);
        assert(product && product.active, "Producto no encontrado o inactivo", 404);
        assert(quantity <= product.quantity, `Inventario insuficiente para ${product.name}`, 409);
        const subtotal = quantity * Number(product.salePrice);
        total += subtotal;
        prepared.push({ productId: product.id, name: product.name, quantity, unitPrice: product.salePrice, subtotal });
      }
      const date = normalizeDate(data.date);
      if (!customer) customer = await repository.add("customers", { name: data.customer.name.trim(), document: data.customer.cedula.trim(), cedula: data.customer.cedula.trim(), phone: data.customer.phone.trim(), email: data.customer.email || "", active: true });
      const sale = await repository.add("sales", { customerId: customer.id, customerName: customer.name, customerCedula: customer.document || customer.cedula, items: prepared, total, date, status: "Activa", responsibleId: user.id, responsibleName: user.name });
      for (const item of prepared) {
        const product = await repository.get("products", item.productId);
        await repository.update("products", item.productId, { quantity: product.quantity - item.quantity });
        await repository.add("movements", { saleId: sale.id, productId: item.productId, productName: item.name, type: "Salida", quantity: item.quantity, date, responsibleId: user.id, responsible: user.name, reason: data.reason || "Venta registrada" });
      }
      return sale;
      });
    },
    async restockProduct(id, quantity, user) {
      return transaction(async () => {
      const product = await repository.get("products", id);
      assert(product && product.active, "Producto no encontrado o inactivo", 404);
      assert(Number.isInteger(Number(quantity)) && Number(quantity) > 0, "La cantidad debe ser un entero mayor que cero");
      const amount = Number(quantity);
      await repository.update("products", id, { quantity: product.quantity + amount });
      return repository.add("movements", {
        productId: id, productName: product.name, type: "Entrada", quantity: amount,
        date: new Date().toISOString(), responsibleId: user.id, responsible: user.name, reason: "Reabastecimiento"
      });
      });
    },
    async updatePurchase(id, data, user) {
      return transaction(async () => {
      const purchase = await repository.get("purchases", id);
      assert(purchase, "Compra no encontrada", 404);
      assert(purchase.status !== "Anulada", "Una compra anulada no puede editarse", 409);
      const supplier = await repository.get("suppliers", data.supplierId || purchase.supplierId);
      assert(supplier && supplier.active, "Proveedor no encontrado o inactivo", 404);
      assert(Array.isArray(data.items) && data.items.length > 0, "Debe agregar al menos un producto");
      let total = 0;
      const prepared = [];
      for (const item of data.items) {
        const product = await repository.get("products", item.productId);
        assert(product && product.active, "Producto no encontrado o inactivo", 404);
        assert(Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0, "Cantidad de compra invalida");
        const quantity = Number(item.quantity);
        const subtotal = quantity * Number(product.purchasePrice);
        total += subtotal;
        prepared.push({ productId: product.id, name: product.name, quantity, unitPrice: product.purchasePrice, subtotal });
      }
      const originalQuantities = new Map();
      purchase.items.forEach(item => originalQuantities.set(item.productId, (originalQuantities.get(item.productId) || 0) + item.quantity));
      for (const [productId, quantity] of originalQuantities) {
        const product = await repository.get("products", productId);
        assert(product && product.quantity >= quantity, "El ajuste produciria existencias negativas", 409);
      }
      const date = data.date ? normalizeDate(data.date) : purchase.date;
      for (const [productId, quantity] of originalQuantities) {
        const product = await repository.get("products", productId);
        await repository.update("products", productId, { quantity: product.quantity - quantity });
      }
      for (const item of prepared) {
        const product = await repository.get("products", item.productId);
        await repository.update("products", item.productId, { quantity: product.quantity + item.quantity });
        await repository.add("movements", { purchaseId: id, productId: item.productId, productName: item.name, type: "Entrada", quantity: item.quantity, date, responsibleId: user.id, responsible: user.name, reason: data.reason || "Edicion de compra" });
      }
      return repository.update("purchases", id, { supplierId: supplier.id, supplierName: supplier.name, items: prepared, total, date, status: "Activa" });
      });
    },
    async annulPurchase(id) {
      return transaction(async () => {
      const purchase = await repository.get("purchases", id);
      assert(purchase, "Compra no encontrada", 404);
      assert(purchase.status !== "Anulada", "La compra ya esta anulada", 409);
      const quantities = new Map();
      purchase.items.forEach(item => quantities.set(item.productId, (quantities.get(item.productId) || 0) + item.quantity));
      for (const [productId, quantity] of quantities) {
        const product = await repository.get("products", productId);
        assert(product && product.quantity >= quantity, `No es posible revertir ${product?.name || "el producto"}: existencias insuficientes`, 409);
      }
      for (const [productId, quantity] of quantities) {
        const product = await repository.get("products", productId);
        await repository.update("products", productId, { quantity: product.quantity - quantity });
        await repository.add("movements", { purchaseId: id, productId, productName: product.name, type: "Salida", quantity, date: new Date().toISOString(), reason: "Anulacion de compra" });
      }
      return repository.update("purchases", id, { status: "Anulada" });
      });
    },
    async updateSale(id, data, user) {
      return transaction(async () => {
      const sale = await repository.get("sales", id);
      assert(sale, "Venta no encontrada", 404);
      assert(sale.status !== "Anulada", "Una venta anulada no puede editarse", 409);
      const customerId = data.customerId === undefined ? sale.customerId : data.customerId;
      assert(customerId, "La cedula del cliente es obligatoria para registrar la venta");
      const customer = await repository.get("customers", customerId);
      assert(customer && (data.customerId === undefined || customer.active), "Cliente no encontrado o inactivo", 404);
      assert(Array.isArray(data.items) && data.items.length > 0, "Debe agregar al menos un producto");
      const prepared = [];
      for (const item of data.items) {
        const product = await repository.get("products", item.productId);
        assert(product && product.active, "Producto no encontrado o inactivo", 404);
        assert(Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0, "Cantidad de venta invalida");
        prepared.push({ productId: product.id, name: product.name, quantity: Number(item.quantity), unitPrice: product.salePrice, subtotal: Number(item.quantity) * Number(product.salePrice) });
      }
      const adjusted = new Map();
      sale.items.forEach(item => adjusted.set(item.productId, (adjusted.get(item.productId) || 0) - item.quantity));
      prepared.forEach(item => adjusted.set(item.productId, (adjusted.get(item.productId) || 0) + item.quantity));
      for (const [productId, delta] of adjusted) {
        const product = await repository.get("products", productId);
        if (product) assert(product.quantity - delta >= 0, `Inventario insuficiente para ${product.name}`, 409);
      }
      const date = data.date ? normalizeDate(data.date) : sale.date;
      for (const [productId, delta] of adjusted) {
        const product = await repository.get("products", productId);
        await repository.update("products", productId, { quantity: product.quantity - delta });
      }
      const total = prepared.reduce((sum, item) => sum + item.subtotal, 0);
      for (const item of prepared) await repository.add("movements", { saleId: id, productId: item.productId, productName: item.name, type: "Ajuste", quantity: item.quantity, date, responsibleId: user.id, responsible: user.name, reason: "Edicion de venta" });
      return repository.update("sales", id, {
        customerId,
        customerName: data.customerId === undefined ? (sale.customerName || customer.name) : customer.name,
        customerCedula: data.customerId === undefined ? (sale.customerCedula || customer.document || customer.cedula) : (customer.document || customer.cedula),
        items: prepared, total, date, status: "Activa"
      });
      });
    },
    async annulSale(id) {
      return transaction(async () => {
      const sale = await repository.get("sales", id);
      assert(sale, "Venta no encontrada", 404);
      assert(sale.status !== "Anulada", "La venta ya esta anulada", 409);
      for (const item of sale.items) {
        const product = await repository.get("products", item.productId);
        assert(product, "Producto no encontrado", 404);
        await repository.update("products", item.productId, { quantity: product.quantity + item.quantity });
        await repository.add("movements", { saleId: id, productId: item.productId, productName: item.name, type: "Entrada", quantity: item.quantity, date: new Date().toISOString(), reason: "Anulacion de venta" });
      }
      return repository.update("sales", id, { status: "Anulada" });
      });
    },
    async adjustInventory(productId, quantity, type, reason, user) {
      return transaction(async () => {
      const product = await repository.get("products", productId); assert(product, "Producto no encontrado", 404);
      assert(Number.isInteger(Number(quantity)) && Number(quantity) > 0, "Cantidad invalida");
      assert(["Entrada", "Salida", "Ajuste"].includes(type), "Tipo de movimiento invalido");
      assert(typeof reason === "string" && reason.trim().length > 0, "El motivo es obligatorio");
      if (type === "Salida" && Number(quantity) > product.quantity) throw Object.assign(new Error("Inventario insuficiente"), { status: 409 });
      const signed = type === "Salida" ? -Number(quantity) : Number(quantity);
      if (type === "Ajuste") assert(Number.isInteger(Number(quantity)), "Cantidad de ajuste invalida");
      const next = product.quantity + signed;
      assert(next >= 0, "El ajuste no puede dejar inventario negativo", 409);
      await repository.update("products", productId, { quantity: next });
      return repository.add("movements", { productId, productName: product.name, type, quantity, date: new Date().toISOString(), responsibleId: user.id, responsible: user.name, reason });
      });
    },
    async createAppointment(data) {
      assert(["Pendiente", "Confirmada", "Atendida", "Cancelada"].includes(data.status || "Pendiente"), "Estado de cita invalido");
      assert(data.customerName && data.professional && data.date && data.time, "Cliente, profesional, fecha y hora son obligatorios");
      assert(isValidDateOnly(data.date), "La fecha de la cita no es valida");
      assert(/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time), "La hora de la cita no es valida");
      assert(!(await repository.list("appointments")).some(a => a.professional === data.professional && a.date === data.date && a.time === data.time && a.status !== "Cancelada"), "El profesional ya tiene una cita en ese horario", 409);
      return repository.add("appointments", data);
    },
    async updateAppointment(id, data) {
      const appointment = await repository.get("appointments", id); assert(appointment, "Cita no encontrada", 404);
      const merged = { ...appointment, ...data };
      if (merged.status && !["Pendiente", "Confirmada", "Atendida", "Cancelada"].includes(merged.status)) throw Object.assign(new Error("Estado de cita invalido"), { status: 400 });
      assert(typeof merged.customerName === "string" && merged.customerName.trim() && typeof merged.professional === "string" && merged.professional.trim(), "Cliente y profesional son obligatorios");
      assert(isValidDateOnly(merged.date), "La fecha de la cita no es valida");
      assert(/^([01]\d|2[0-3]):[0-5]\d$/.test(merged.time), "La hora de la cita no es valida");
      assert(!(await repository.list("appointments")).some(a => a.id !== id && a.professional === merged.professional && a.date === merged.date && a.time === merged.time && a.status !== "Cancelada"), "El profesional ya tiene una cita en ese horario", 409);
      return repository.update("appointments", id, data);
    }
  };
}

module.exports = { createBusinessService };
