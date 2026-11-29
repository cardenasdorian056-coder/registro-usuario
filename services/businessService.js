const bcrypt = require("bcryptjs");
const { validateUser, validateProduct, assert, isEmail, isPassword } = require("../validators/validators");

function createBusinessService(repository) {
  const publicUser = (u) => u ? ({ id: u.id, name: u.name, email: u.email, cedula: u.cedula || null, phone: u.phone || null, role: u.role, active: u.active, photo: u.photo || null }) : null;

  return {
    publicUser,
    async login(email, password) {
      assert(isEmail(email), "Ingrese un correo electronico valido");
      assert(typeof password === "string" && password.length > 0, "La contrasena es obligatoria");
      const user = repository.findUserByEmail(email);
      assert(user && user.active, "Credenciales incorrectas", 401);
      assert(await bcrypt.compare(password, user.passwordHash), "Credenciales incorrectas", 401);
      assert(user.role !== "Cliente", "Los clientes no necesitan iniciar sesion; consulta el horario publico de citas", 403);
      return { token: repository.createSession(user.id), user: publicUser(user) };
    },
    async createUser(data) {
      validateUser(data); assert(isPassword(data.password), "La contrasena debe tener 8 caracteres, letras y numeros");
      assert(!repository.findUserByEmail(data.email), "El correo ya esta registrado");
      const passwordHash = await bcrypt.hash(data.password, 10);
      assert(!repository.findUserByEmail(data.email), "El correo ya esta registrado");
      return publicUser(repository.add("users", { name: data.name, email: data.email, cedula: data.cedula || null, phone: data.phone || null, role: data.role, photo: data.photo || null, active: data.active !== false, passwordHash }));
    },
    updateUser(id, data) {
      const user = repository.get("users", id); assert(user, "Usuario no encontrado", 404);
      validateUser({ name: data.name ?? user.name, email: data.email ?? user.email, role: data.role ?? user.role, photo: data.photo ?? user.photo });
      assert(!repository.list("users").some(u => u.id !== id && u.email.toLowerCase() === String(data.email ?? user.email).toLowerCase()), "El correo ya esta registrado");
      const changes = {};
      ["name", "email", "cedula", "phone", "role", "active", "photo"].forEach(key => { if (data[key] !== undefined) changes[key] = data[key]; });
      return publicUser(repository.update("users", id, changes));
    },
    async createProduct(data) {
      validateProduct(data);
      assert(!repository.list("products").some(p => p.code.toLowerCase() === data.code.toLowerCase()), "El codigo de producto ya existe");
      assert(repository.list("categories").length ? true : false, "No hay categorias configuradas");
      if (data.supplierId) {
        const supplier = repository.get("suppliers", data.supplierId);
        assert(supplier && supplier.active, "El proveedor seleccionado no existe o esta inactivo", 409);
      }
      return repository.add("products", { ...data, purchasePrice: Number(data.purchasePrice), salePrice: Number(data.salePrice), quantity: Number(data.quantity), minStock: Number(data.minStock), active: data.active !== false });
    },
    updateProduct(id, data) {
      const product = repository.get("products", id); assert(product, "Producto no encontrado", 404);
      const merged = { ...product, ...data };
      validateProduct(merged);
      assert(!repository.list("products").some(p => p.id !== id && p.code.toLowerCase() === String(merged.code).toLowerCase()), "El codigo de producto ya existe");
      if (merged.supplierId) {
        const supplier = repository.get("suppliers", merged.supplierId);
        assert(supplier && supplier.active, "El proveedor seleccionado no existe o esta inactivo", 409);
      }
      return repository.update("products", id, merged);
    },
    createPurchase(data, user) {
      const supplier = repository.get("suppliers", data.supplierId);
      assert(supplier && supplier.active, "Proveedor no encontrado o inactivo", 404);
      assert(Array.isArray(data.items) && data.items.length > 0, "Debe agregar al menos un producto");
      let total = 0;
      const prepared = data.items.map(item => {
        const product = repository.get("products", item.productId);
        assert(product && product.active, "Producto no encontrado o inactivo", 404);
        assert(Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0, "Cantidad de compra invalida");
        const quantity = Number(item.quantity);
        const subtotal = quantity * Number(product.purchasePrice);
        total += subtotal;
        return { productId: product.id, name: product.name, quantity, unitPrice: product.purchasePrice, subtotal };
      });
      const date = data.date ? new Date(data.date).toISOString() : new Date().toISOString();
      const purchase = repository.add("purchases", { supplierId: data.supplierId, items: prepared, total, date, status: "Activa", responsibleId: user.id });
      prepared.forEach(item => {
        const product = repository.get("products", item.productId);
        repository.update("products", item.productId, { quantity: product.quantity + item.quantity });
        repository.add("movements", { purchaseId: purchase.id, productId: item.productId, productName: item.name, type: "Entrada", quantity: item.quantity, date, responsible: user.name, reason: data.reason || "Compra registrada" });
      });
      return purchase;
    },
    createSale(data, user) {
      assert(Array.isArray(data.items) && data.items.length > 0, "Debe agregar al menos un producto");
      if (data.customerId) {
        const customer = repository.get("customers", data.customerId);
        assert(customer && customer.active, "Cliente no encontrado o inactivo", 404);
      }
      let total = 0;
      const prepared = data.items.map(item => {
        const product = repository.get("products", item.productId);
        assert(product && product.active, "Producto no encontrado o inactivo", 404);
        assert(Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0, "Cantidad de venta invalida");
        const quantity = Number(item.quantity);
        assert(quantity <= product.quantity, `Inventario insuficiente para ${product.name}`, 409);
        const subtotal = quantity * Number(product.salePrice);
        total += subtotal;
        return { productId: product.id, name: product.name, quantity, unitPrice: product.salePrice, subtotal };
      });
      const date = data.date ? new Date(data.date).toISOString() : new Date().toISOString();
      const sale = repository.add("sales", { customerId: data.customerId || null, items: prepared, total, date, status: "Activa", responsibleId: user.id });
      prepared.forEach(item => {
        const product = repository.get("products", item.productId);
        repository.update("products", item.productId, { quantity: product.quantity - item.quantity });
        repository.add("movements", { saleId: sale.id, productId: item.productId, productName: item.name, type: "Salida", quantity: item.quantity, date, responsible: user.name, reason: data.reason || "Venta registrada" });
      });
      return sale;
    },
    restockProduct(id, quantity, user) {
      const product = repository.get("products", id);
      assert(product && product.active, "Producto no encontrado o inactivo", 404);
      assert(Number.isInteger(Number(quantity)) && Number(quantity) > 0, "La cantidad debe ser un entero mayor que cero");
      const amount = Number(quantity);
      repository.update("products", id, { quantity: product.quantity + amount });
      return repository.add("movements", {
        productId: id, productName: product.name, type: "Entrada", quantity: amount,
        date: new Date().toISOString(), responsible: user.name, reason: "Reabastecimiento"
      });
    },
    updatePurchase(id, data, user) {
      const purchase = repository.get("purchases", id);
      assert(purchase, "Compra no encontrada", 404);
      assert(purchase.status !== "Anulada", "Una compra anulada no puede editarse", 409);
      const supplier = repository.get("suppliers", data.supplierId || purchase.supplierId);
      assert(supplier && supplier.active, "Proveedor no encontrado o inactivo", 404);
      assert(Array.isArray(data.items) && data.items.length > 0, "Debe agregar al menos un producto");
      let total = 0;
      const prepared = data.items.map(item => {
        const product = repository.get("products", item.productId);
        assert(product && product.active, "Producto no encontrado o inactivo", 404);
        assert(Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0, "Cantidad de compra invalida");
        const quantity = Number(item.quantity);
        const subtotal = quantity * Number(product.purchasePrice);
        total += subtotal;
        return { productId: product.id, name: product.name, quantity, unitPrice: product.purchasePrice, subtotal };
      });
      for (const item of purchase.items) {
        const product = repository.get("products", item.productId);
        assert(product.quantity >= item.quantity, "El ajuste produciria existencias negativas", 409);
      }
      purchase.items.forEach(item => {
        const product = repository.get("products", item.productId);
        repository.update("products", item.productId, { quantity: product.quantity - item.quantity });
      });
      prepared.forEach(item => {
        const product = repository.get("products", item.productId);
        repository.update("products", item.productId, { quantity: product.quantity + item.quantity });
        repository.add("movements", { purchaseId: id, productId: item.productId, productName: item.name, type: "Entrada", quantity: item.quantity, date: new Date(data.date || purchase.date).toISOString(), responsible: user.name, reason: data.reason || "Edicion de compra" });
      });
      return repository.update("purchases", id, { supplierId: supplier.id, items: prepared, total, date: data.date ? new Date(data.date).toISOString() : purchase.date, status: "Activa" });
    },
    annulPurchase(id) {
      const purchase = repository.get("purchases", id);
      assert(purchase, "Compra no encontrada", 404);
      assert(purchase.status !== "Anulada", "La compra ya esta anulada", 409);
      for (const item of purchase.items) {
        const product = repository.get("products", item.productId);
        assert(product && product.quantity >= item.quantity, `No es posible revertir ${item.name}: existencias insuficientes`, 409);
      }
      purchase.items.forEach(item => {
        const product = repository.get("products", item.productId);
        repository.update("products", item.productId, { quantity: product.quantity - item.quantity });
        repository.add("movements", { purchaseId: id, productId: item.productId, productName: item.name, type: "Salida", quantity: item.quantity, date: new Date().toISOString(), reason: "Anulacion de compra" });
      });
      return repository.update("purchases", id, { status: "Anulada" });
    },
    updateSale(id, data, user) {
      const sale = repository.get("sales", id);
      assert(sale, "Venta no encontrada", 404);
      assert(sale.status !== "Anulada", "Una venta anulada no puede editarse", 409);
      if (data.customerId) {
        const customer = repository.get("customers", data.customerId);
        assert(customer && customer.active, "Cliente no encontrado o inactivo", 404);
      }
      assert(Array.isArray(data.items) && data.items.length > 0, "Debe agregar al menos un producto");
      const prepared = data.items.map(item => {
        const product = repository.get("products", item.productId);
        assert(product && product.active, "Producto no encontrado o inactivo", 404);
        assert(Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0, "Cantidad de venta invalida");
        return { productId: product.id, name: product.name, quantity: Number(item.quantity), unitPrice: product.salePrice, subtotal: Number(item.quantity) * Number(product.salePrice) };
      });
      const adjusted = new Map();
      sale.items.forEach(item => adjusted.set(item.productId, (adjusted.get(item.productId) || 0) - item.quantity));
      prepared.forEach(item => adjusted.set(item.productId, (adjusted.get(item.productId) || 0) + item.quantity));
      for (const [productId, delta] of adjusted) {
        const product = repository.get("products", productId);
        if (product) assert(product.quantity - delta >= 0, `Inventario insuficiente para ${product.name}`, 409);
      }
      for (const [productId, delta] of adjusted) {
        const product = repository.get("products", productId);
        repository.update("products", productId, { quantity: product.quantity - delta });
      }
      const total = prepared.reduce((sum, item) => sum + item.subtotal, 0);
      prepared.forEach(item => repository.add("movements", { saleId: id, productId: item.productId, productName: item.name, type: "Ajuste", quantity: item.quantity, date: new Date(data.date || sale.date).toISOString(), responsible: user.name, reason: "Edicion de venta" }));
      return repository.update("sales", id, { customerId: data.customerId === undefined ? sale.customerId : (data.customerId || null), items: prepared, total, date: data.date ? new Date(data.date).toISOString() : sale.date, status: "Activa" });
    },
    annulSale(id) {
      const sale = repository.get("sales", id);
      assert(sale, "Venta no encontrada", 404);
      assert(sale.status !== "Anulada", "La venta ya esta anulada", 409);
      sale.items.forEach(item => {
        const product = repository.get("products", item.productId);
        assert(product, "Producto no encontrado", 404);
        repository.update("products", item.productId, { quantity: product.quantity + item.quantity });
        repository.add("movements", { saleId: id, productId: item.productId, productName: item.name, type: "Entrada", quantity: item.quantity, date: new Date().toISOString(), reason: "Anulacion de venta" });
      });
      return repository.update("sales", id, { status: "Anulada" });
    },
    adjustInventory(productId, quantity, type, reason, user) {
      const product = repository.get("products", productId); assert(product, "Producto no encontrado", 404);
      assert(Number.isInteger(Number(quantity)) && Number(quantity) > 0, "Cantidad invalida");
      if (type === "Salida" && Number(quantity) > product.quantity) throw Object.assign(new Error("Inventario insuficiente"), { status: 409 });
      const signed = type === "Salida" ? -Number(quantity) : Number(quantity);
      if (type === "Ajuste") assert(Number.isInteger(Number(quantity)), "Cantidad de ajuste invalida");
      const next = product.quantity + signed;
      assert(next >= 0, "El ajuste no puede dejar inventario negativo", 409);
      repository.update("products", productId, { quantity: next });
      return repository.add("movements", { productId, productName: product.name, type, quantity, date: new Date().toISOString(), responsible: user.name, reason });
    },
    createAppointment(data) {
      assert(["Pendiente", "Confirmada", "Atendida", "Cancelada"].includes(data.status || "Pendiente"), "Estado de cita invalido");
      assert(data.customerName && data.professional && data.date && data.time, "Cliente, profesional, fecha y hora son obligatorios");
      assert(!repository.list("appointments").some(a => a.professional === data.professional && a.date === data.date && a.time === data.time && a.status !== "Cancelada"), "El profesional ya tiene una cita en ese horario", 409);
      return repository.add("appointments", data);
    },
    updateAppointment(id, data) {
      const appointment = repository.get("appointments", id); assert(appointment, "Cita no encontrada", 404);
      const merged = { ...appointment, ...data };
      if (merged.status && !["Pendiente", "Confirmada", "Atendida", "Cancelada"].includes(merged.status)) throw Object.assign(new Error("Estado de cita invalido"), { status: 400 });
      assert(!repository.list("appointments").some(a => a.id !== id && a.professional === merged.professional && a.date === merged.date && a.time === merged.time && a.status !== "Cancelada"), "El profesional ya tiene una cita en ese horario", 409);
      return repository.update("appointments", id, data);
    }
  };
}

module.exports = { createBusinessService };
