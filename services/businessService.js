const bcrypt = require("bcryptjs");
const { validateUser, validateProduct, assert, isEmail, isPassword } = require("../validators/validators");

function createBusinessService(repository) {
  const publicUser = (u) => u ? ({ id: u.id, name: u.name, email: u.email, role: u.role, active: u.active, photo: u.photo || null }) : null;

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
    async requestRegistration(data) {
      validateUser({ ...data, role: data.role || "Cliente" });
      assert(isPassword(data.password), "La contrasena debe tener 8 caracteres, letras y numeros");
      assert(!repository.findUserByEmail(data.email), "El correo ya esta registrado");
      assert(!repository.list("registrationRequests").some(r => r.email.toLowerCase() === data.email.toLowerCase() && r.status === "Pendiente"), "Ya existe una solicitud pendiente");
      const passwordHash = await bcrypt.hash(data.password, 10);
      assert(!repository.findUserByEmail(data.email), "El correo ya esta registrado");
      assert(!repository.list("registrationRequests").some(r => r.email.toLowerCase() === data.email.toLowerCase() && r.status === "Pendiente"), "Ya existe una solicitud pendiente");
      return repository.add("registrationRequests", {
        name: data.name, email: data.email, role: data.role || "Cliente", photo: data.photo || null,
        passwordHash, status: "Pendiente", createdAt: new Date().toISOString()
      });
    },
    async resolveRegistration(id, decision) {
      const request = repository.get("registrationRequests", id);
      assert(request, "Solicitud no encontrada", 404);
      assert(["Aprobada", "Rechazada"].includes(decision), "Decision invalida");
      if (decision === "Aprobada") {
        assert(!repository.findUserByEmail(request.email), "El correo ya esta registrado");
        repository.add("users", { name: request.name, email: request.email, passwordHash: request.passwordHash, role: request.role, active: true });
      }
      return repository.update("registrationRequests", id, { status: decision });
    },
    async createUser(data) {
      validateUser(data); assert(isPassword(data.password), "La contrasena debe tener 8 caracteres, letras y numeros");
      assert(!repository.findUserByEmail(data.email), "El correo ya esta registrado");
      const passwordHash = await bcrypt.hash(data.password, 10);
      assert(!repository.findUserByEmail(data.email), "El correo ya esta registrado");
      return publicUser(repository.add("users", { name: data.name, email: data.email, role: data.role, photo: data.photo || null, active: data.active !== false, passwordHash }));
    },
    updateUser(id, data) {
      const user = repository.get("users", id); assert(user, "Usuario no encontrado", 404);
      validateUser({ name: data.name ?? user.name, email: data.email ?? user.email, role: data.role ?? user.role, photo: data.photo ?? user.photo });
      assert(!repository.list("users").some(u => u.id !== id && u.email.toLowerCase() === String(data.email ?? user.email).toLowerCase()), "El correo ya esta registrado");
      const changes = {};
      ["name", "email", "role", "active", "photo"].forEach(key => { if (data[key] !== undefined) changes[key] = data[key]; });
      return publicUser(repository.update("users", id, changes));
    },
    async createProduct(data) {
      validateProduct(data);
      assert(!repository.list("products").some(p => p.code.toLowerCase() === data.code.toLowerCase()), "El codigo de producto ya existe");
      assert(repository.list("categories").length ? true : false, "No hay categorias configuradas");
      return repository.add("products", { ...data, purchasePrice: Number(data.purchasePrice), salePrice: Number(data.salePrice), quantity: Number(data.quantity), minStock: Number(data.minStock), active: data.active !== false });
    },
    updateProduct(id, data) {
      const product = repository.get("products", id); assert(product, "Producto no encontrado", 404);
      const merged = { ...product, ...data };
      validateProduct(merged);
      assert(!repository.list("products").some(p => p.id !== id && p.code.toLowerCase() === String(merged.code).toLowerCase()), "El codigo de producto ya existe");
      return repository.update("products", id, merged);
    },
    createPurchase(data, user) {
      assert(repository.get("suppliers", data.supplierId), "Proveedor no encontrado", 404);
      assert(Array.isArray(data.items) && data.items.length > 0, "Debe agregar al menos un producto");
      let total = 0;
      const items = data.items.map(item => {
        const product = repository.get("products", item.productId);
        assert(product, "Producto no encontrado", 404);
        assert(Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0, "Cantidad de compra invalida");
        const quantity = Number(item.quantity);
        const subtotal = quantity * Number(product.purchasePrice);
        total += subtotal;
        repository.update("products", product.id, { quantity: product.quantity + quantity });
        repository.add("movements", { productId: product.id, productName: product.name, type: "Entrada", quantity, date: new Date().toISOString(), responsible: user.name, reason: data.reason || "Compra registrada" });
        return { productId: product.id, name: product.name, quantity, unitPrice: product.purchasePrice, subtotal };
      });
      return repository.add("purchases", { supplierId: data.supplierId, items, total, date: new Date().toISOString(), responsibleId: user.id });
    },
    createSale(data, user) {
      assert(Array.isArray(data.items) && data.items.length > 0, "Debe agregar al menos un producto");
      let total = 0;
      const items = data.items.map(item => {
        const product = repository.get("products", item.productId);
        assert(product, "Producto no encontrado", 404);
        assert(Number.isInteger(Number(item.quantity)) && Number(item.quantity) > 0, "Cantidad de venta invalida");
        const quantity = Number(item.quantity);
        assert(quantity <= product.quantity, `Inventario insuficiente para ${product.name}`, 409);
        const subtotal = quantity * Number(product.salePrice);
        total += subtotal;
        repository.update("products", product.id, { quantity: product.quantity - quantity });
        repository.add("movements", { productId: product.id, productName: product.name, type: "Salida", quantity, date: new Date().toISOString(), responsible: user.name, reason: data.reason || "Venta registrada" });
        return { productId: product.id, name: product.name, quantity, unitPrice: product.salePrice, subtotal };
      });
      return repository.add("sales", { customerId: data.customerId || null, items, total, date: new Date().toISOString(), responsibleId: user.id });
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
