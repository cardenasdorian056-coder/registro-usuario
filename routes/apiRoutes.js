const express = require("express");
const { authenticate, allow, requireEditPassword } = require("../middlewares/auth");
const { createBusinessService } = require("../services/businessService");
const { assert, requiredText } = require("../validators/validators");

function createApiRouter(repository) {
  const router = express.Router();
  const service = createBusinessService(repository);
  const auth = authenticate(repository);

  router.post("/auth/login", async (req, res, next) => {
    try { res.json(await service.login(req.body.email, req.body.password)); } catch (error) { next(error); }
  });
  router.post("/auth/logout", auth, async (req, res) => {
    const token = req.header("authorization").replace(/^Bearer\s+/i, "");
    await repository.deleteSession(token);
    res.json({ message: "Sesion cerrada" });
  });
  router.get("/auth/me", auth, (req, res) => res.json({ user: service.publicUser(req.user) }));
  router.get("/profile", auth, (req, res) => res.json({ user: service.publicUser(req.user) }));
  router.put("/profile", auth, requireEditPassword, async (req, res, next) => {
    try {
      const changes = {};
      ["name", "email", "cedula", "photo"].forEach(key => {
        if (req.body[key] !== undefined) changes[key] = req.body[key];
      });
      res.json({ user: await service.updateUser(req.user.id, changes) });
    } catch (error) { next(error); }
  });

  router.get("/public/appointments", async (req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const appointments = (await repository.list("appointments"))
      .filter(appointment => appointment.date >= today && appointment.status !== "Cancelada")
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
      .map(({ date, time, professional, status }) => ({ date, time, professional, status }));
    res.json(appointments);
  });

  router.get("/users", auth, allow("Administrador"), async (req, res) =>
    res.json((await repository.list("users")).map(service.publicUser)));
  router.post("/users", auth, allow("Administrador"), async (req, res, next) => {
    try { res.status(201).json(await service.createUser(req.body)); } catch (error) { next(error); }
  });
  router.put("/users/:id", auth, allow("Administrador"), requireEditPassword, async (req, res, next) => {
    try { res.json(await service.updateUser(req.params.id, req.body)); } catch (error) { next(error); }
  });
  router.delete("/users/:id", auth, allow("Administrador"), requireEditPassword, async (req, res, next) => {
    try {
      assert(req.params.id !== req.user.id, "No puedes eliminar tu propio usuario", 409);
      assert(await repository.get("users", req.params.id), "Usuario no encontrado", 404);
      assert(await repository.update("users", req.params.id, { active: false }), "No fue posible inactivar el usuario", 409);
      res.json({ message: "Usuario inactivado" });
    } catch (error) { next(error); }
  });

  router.get("/customers", auth, allow("Administrador", "Empleado", "Enfermera"), async (req, res) =>
    res.json(await repository.list("customers", req.query)));
  router.post("/customers", auth, allow("Administrador", "Empleado", "Enfermera"), async (req, res, next) => {
    try {
      assert(requiredText(req.body.name), "El nombre es obligatorio");
      assert(/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email || ""), "Correo invalido");
      const document = String(req.body.document || req.body.cedula || "").trim();
      assert(requiredText(document), "La cedula es obligatoria");
      assert(!(await repository.list("customers")).some(customer => String(customer.document || customer.cedula) === document), "Ya existe un cliente con esa cedula", 409);
      assert(requiredText(req.body.phone), "El telefono es obligatorio");
      res.status(201).json(await repository.add("customers", { ...req.body, document, cedula: document, active: req.body.active !== false }));
    } catch (error) { next(error); }
  });
  router.put("/customers/:id", auth, allow("Administrador", "Empleado"), requireEditPassword, async (req, res, next) => {
    try {
      const existing = await repository.get("customers", req.params.id);
      assert(existing, "Cliente no encontrado", 404);
      assert(requiredText(req.body.name || existing.name), "El nombre es obligatorio");
      const data = { ...existing, ...req.body };
      const document = String(data.document || data.cedula || "").trim();
      assert(requiredText(document), "La cedula es obligatoria");
      assert(requiredText(data.phone), "El telefono es obligatorio");
      assert(!(await repository.list("customers")).some(customer => customer.id !== req.params.id && String(customer.document || customer.cedula).trim() === document), "Ya existe un cliente con esa cedula", 409);
      res.json(await repository.update("customers", req.params.id, { ...req.body, document, cedula: document }));
    } catch (error) { next(error); }
  });
  router.delete("/customers/:id", auth, allow("Administrador", "Empleado"), requireEditPassword, async (req, res, next) => {
    try {
      assert(await repository.get("customers", req.params.id), "Cliente no encontrado", 404);
      await repository.update("customers", req.params.id, { active: false });
      res.json({ message: "Cliente inactivado" });
    } catch (error) { next(error); }
  });

  router.get("/categories", auth, async (req, res) => res.json(await repository.list("categories")));
  router.post("/categories", auth, allow("Administrador"), async (req, res, next) => {
    try {
      assert(requiredText(req.body.code), "El codigo de la categoria es obligatorio");
      assert(requiredText(req.body.name), "El nombre de la categoria es obligatorio");
      const categories = await repository.list("categories");
      const code = req.body.code.trim(), name = req.body.name.trim();
      assert(!categories.some(category => category.code.toLowerCase() === code.toLowerCase() || category.name.toLowerCase() === name.toLowerCase()), "Esta categoria ya existe", 409);
      res.status(201).json(await repository.addCategory(code, name));
    } catch (error) { next(error); }
  });
  router.put("/categories/:name", auth, allow("Administrador"), requireEditPassword, async (req, res, next) => {
    try {
      assert(requiredText(req.body.code), "El codigo de la categoria es obligatorio");
      assert(requiredText(req.body.name), "El nombre de la categoria es obligatorio");
      const oldName=decodeURIComponent(req.params.name),code=req.body.code.trim(),name=req.body.name.trim();
      const categories=await repository.list("categories");
      assert(!categories.some(category=>category.name!==oldName&&(category.code.toLowerCase()===code.toLowerCase()||category.name.toLowerCase()===name.toLowerCase())),"Esta categoria ya existe",409);
      const result = await repository.updateCategory(oldName,code,name);
      assert(result, "Categoria no encontrada", 404);
      res.json(result);
    } catch (error) { next(error); }
  });
  router.delete("/categories/:name", auth, allow("Administrador"), requireEditPassword, async (req, res, next) => {
    try {
      assert(await repository.removeCategory(decodeURIComponent(req.params.name)), "La categoria no existe o tiene productos asociados", 409);
      res.json({ message: "Categoria eliminada" });
    } catch (error) { next(error); }
  });
  router.get("/products", auth, allow("Administrador", "Empleado", "Enfermera"), async (req, res) => {
    const products = await repository.list("products", req.query);
    res.json(req.user.role === "Administrador" ? products : products.map(({ id, code, name, category, salePrice, quantity, minStock, expirationDate, active }) => ({ id, code, name, category, salePrice, quantity, minStock, expirationDate, active })));
  });
  router.post("/products", auth, allow("Administrador"), async (req, res, next) => {
    try { res.status(201).json(await service.createProduct(req.body)); } catch (error) { next(error); }
  });
  router.put("/products/:id", auth, allow("Administrador"), requireEditPassword, async (req, res, next) => {
    try { res.json(await service.updateProduct(req.params.id, req.body)); } catch (error) { next(error); }
  });
  router.delete("/products/:id", auth, allow("Administrador"), requireEditPassword, async (req, res, next) => {
    try {
      assert(await repository.get("products", req.params.id), "Producto no encontrado", 404);
      await repository.update("products", req.params.id, { active: false });
      res.json({ message: "Producto inactivado" });
    } catch (error) { next(error); }
  });
  router.post("/products/:id/restock", auth, allow("Administrador", "Empleado"), async (req, res, next) => {
    try {
      const movement = await service.restockProduct(req.params.id, req.body.quantity, req.user);
      res.status(201).json(movement);
    } catch (error) { next(error); }
  });

  router.get("/suppliers", auth, allow("Administrador", "Empleado"), async (req, res) => res.json(await repository.list("suppliers", req.query)));
  router.post("/suppliers", auth, allow("Administrador"), async (req, res, next) => {
    try {
      assert(requiredText(req.body.name), "El nombre es obligatorio");
      assert(requiredText(req.body.nit), "El NIT es obligatorio");
      assert(/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email || ""), "Correo invalido");
      assert(!(await repository.list("suppliers")).some(s => s.nit && s.nit === req.body.nit), "Ya existe un proveedor con ese NIT", 409);
      res.status(201).json(await repository.add("suppliers", { ...req.body, active: req.body.active !== false }));
    } catch (error) { next(error); }
  });
  router.put("/suppliers/:id", auth, allow("Administrador"), requireEditPassword, async (req, res, next) => {
    try {
      const existing = await repository.get("suppliers", req.params.id);
      assert(existing, "Proveedor no encontrado", 404);
      const data = { ...existing, ...req.body };
      assert(requiredText(data.name), "El nombre es obligatorio");
      assert(requiredText(data.nit), "El NIT es obligatorio");
      assert(!(await repository.list("suppliers")).some(supplier => supplier.id !== req.params.id && supplier.nit === data.nit), "Ya existe un proveedor con ese NIT", 409);
      res.json(await repository.update("suppliers", req.params.id, req.body));
    } catch (error) { next(error); }
  });
  router.delete("/suppliers/:id", auth, allow("Administrador"), requireEditPassword, async (req, res, next) => {
    try {
      assert(await repository.get("suppliers", req.params.id), "Proveedor no encontrado", 404);
      await repository.update("suppliers", req.params.id, { active: false });
      res.json({ message: "Proveedor inactivado" });
    } catch (error) { next(error); }
  });

  router.get("/purchases", auth, allow("Administrador", "Empleado"), async (req, res) => res.json(await repository.list("purchases", req.query)));
  router.get("/purchases/products", auth, allow("Administrador", "Empleado"), async (req, res) => {
    const products = await repository.list("products", req.query);
    res.json(products.map(({ id, code, barcode, name, category, purchasePrice, active }) => ({
      id, code, barcode, name, category, purchasePrice, active
    })));
  });
  router.get("/purchases/:id", auth, allow("Administrador", "Empleado"), async (req, res, next) => {
    const purchase = await repository.get("purchases", req.params.id);
    if (!purchase) return next(Object.assign(new Error("Compra no encontrada"), { status: 404 }));
    res.json(purchase);
  });
  router.post("/purchases", auth, allow("Administrador", "Empleado"), async (req, res, next) => {
    try { res.status(201).json(await service.createPurchase(req.body, req.user)); } catch (error) { next(error); }
  });
  router.put("/purchases/:id", auth, allow("Administrador"), async (req, res, next) => {
    try { res.json(await service.updatePurchase(req.params.id, req.body, req.user)); } catch (error) { next(error); }
  });
  router.delete("/purchases/:id", auth, allow("Administrador"), requireEditPassword, async (req, res, next) => {
    try { res.json(await service.annulPurchase(req.params.id)); } catch (error) { next(error); }
  });
  router.get("/sales", auth, allow("Administrador", "Empleado", "Enfermera"), async (req, res) => res.json(await repository.list("sales", req.query)));
  router.get("/sales/:id", auth, allow("Administrador", "Empleado", "Enfermera"), async (req, res, next) => {
    const sale = await repository.get("sales", req.params.id);
    if (!sale) return next(Object.assign(new Error("Venta no encontrada"), { status: 404 }));
    res.json(sale);
  });
  router.post("/sales", auth, allow("Administrador", "Empleado", "Enfermera"), async (req, res, next) => {
    try { res.status(201).json(await service.createSale(req.body, req.user)); } catch (error) { next(error); }
  });
  router.put("/sales/:id", auth, allow("Administrador", "Empleado"), async (req, res, next) => {
    try { res.json(await service.updateSale(req.params.id, req.body, req.user)); } catch (error) { next(error); }
  });
  router.delete("/sales/:id", auth, allow("Administrador"), requireEditPassword, async (req, res, next) => {
    try { res.json(await service.annulSale(req.params.id)); } catch (error) { next(error); }
  });
  router.get("/movements", auth, allow("Administrador", "Empleado"), async (req, res) => res.json(await repository.list("movements", req.query)));
  router.get("/movements/:id", auth, allow("Administrador", "Empleado"), async (req, res, next) => {
    const movement = await repository.get("movements", req.params.id);
    if (!movement) return next(Object.assign(new Error("Movimiento no encontrado"), { status: 404 }));
    res.json(movement);
  });
  router.post("/movements", auth, allow("Administrador", "Empleado"), async (req, res, next) => {
    try { res.status(201).json(await service.adjustInventory(req.body.productId, req.body.quantity, req.body.type, req.body.reason, req.user)); } catch (error) { next(error); }
  });

  router.get("/appointments", auth, allow("Administrador", "Empleado", "Enfermera"), async (req, res) => {
    const appointments = await repository.list("appointments", req.query);
    res.json(appointments);
  });
  router.post("/appointments", auth, allow("Administrador", "Empleado", "Enfermera"), async (req, res, next) => {
    try { res.status(201).json(await service.createAppointment({ ...req.body, status: req.body.status || "Pendiente" })); } catch (error) { next(error); }
  });
  router.put("/appointments/:id", auth, allow("Administrador", "Empleado", "Enfermera"), requireEditPassword, async (req, res, next) => {
    try {
      res.json(await service.updateAppointment(req.params.id, req.body));
    } catch (error) { next(error); }
  });
  router.delete("/appointments/:id", auth, allow("Administrador", "Empleado", "Enfermera"), requireEditPassword, async (req, res, next) => {
    try {
      assert(await repository.remove("appointments", req.params.id), "Cita no encontrada", 404);
      res.json({ message: "Cita eliminada" });
    } catch (error) { next(error); }
  });

  router.get("/dashboard", auth, allow("Administrador", "Empleado", "Enfermera"), async (req, res) => {
    const products = await repository.list("products");
    const now = new Date();
    const soon = new Date(now); soon.setDate(now.getDate() + 60);
    const appointments = await repository.list("appointments");
    const summary = {
      totalProducts: products.length,
      availableProducts: products.filter(p => p.quantity > 0).length,
      lowStockProducts: products.filter(p => p.quantity <= p.minStock).length,
      expiringProducts: products.filter(p => p.expirationDate && new Date(p.expirationDate) <= soon).length,
      totalSales: (await repository.list("sales")).length,
      pendingAppointments: appointments.filter(a => a.status === "Pendiente").length
    };
    if (req.user.role === "Administrador") {
      summary.purchaseCount = (await repository.list("purchases")).length;
    }
    res.json(summary);
  });

  router.get("/dashboard/analytics", auth, allow("Administrador", "Empleado", "Enfermera"), async (req, res) => {
    const sales = await repository.list("sales");
    const dailySales = new Map();
    const productUnits = new Map();
    const employeeSales = new Map();
    const customerSales = new Map();

    for (const sale of sales) {
      const date = String(sale.date || "").slice(0, 10);
      if (date) {
        const daily = dailySales.get(date) || { date, count: 0, revenue: 0 };
        daily.count += 1;
        daily.revenue += Number(sale.total) || 0;
        dailySales.set(date, daily);
      }
      for (const item of sale.items || []) {
        const product = productUnits.get(item.productId) || { productId: item.productId, name: item.name, units: 0 };
        product.units += Number(item.quantity) || 0;
        productUnits.set(item.productId, product);
      }
      if (sale.responsibleId) {
        const employee = employeeSales.get(sale.responsibleId) || { employeeId: sale.responsibleId, salesCount: 0, revenue: 0 };
        employee.salesCount += 1;
        employee.revenue += Number(sale.total) || 0;
        employeeSales.set(sale.responsibleId, employee);
      }
      if (sale.customerId) {
        const customer = customerSales.get(sale.customerId) || { customerId: sale.customerId, visits: 0 };
        customer.visits += 1;
        customerSales.set(sale.customerId, customer);
      }
    }

    const productsSold = [...productUnits.values()].sort((a, b) => b.units - a.units || a.name.localeCompare(b.name));
    const daily = [...dailySales.values()].sort((a, b) => a.date.localeCompare(b.date));
    const analytics = {
      salesByDay: daily,
      topProduct: productsSold[0] || null,
      leastSoldProduct: productsSold.length ? productsSold[productsSold.length - 1] : null
    };

    if (req.user.role === "Administrador") {
      const users = await repository.list("users");
      const customers = await repository.list("customers");
      analytics.topEmployee = [...employeeSales.values()]
        .map(row => ({ ...row, name: users.find(user => user.id === row.employeeId)?.name || "Usuario eliminado" }))
        .sort((a, b) => b.salesCount - a.salesCount || b.revenue - a.revenue)[0] || null;
      analytics.frequentCustomer = [...customerSales.values()]
        .map(row => ({ ...row, name: customers.find(customer => customer.id === row.customerId)?.name || "Cliente eliminado" }))
        .sort((a, b) => b.visits - a.visits)[0] || null;
    }
    res.json(analytics);
  });

  router.get("/reports/providers", auth, allow("Administrador"), async (req, res) =>
    res.json((await repository.list("suppliers")).map(({ name, laboratory, nit, email, phone, address }) =>
      ({ name, laboratory, nit, email, phone, address })))
  );
  router.get("/reports/top-products", auth, allow("Administrador"), async (req, res) => {
    const month = String(req.query.month || new Date().toISOString().slice(0, 7));
    const totals = new Map();
    (await repository.list("sales")).filter(sale => sale.status !== "Anulada" && String(sale.date).slice(0, 7) === month).forEach(sale => {
      (sale.items || []).forEach(item => totals.set(item.productId, (totals.get(item.productId) || 0) + Number(item.quantity)));
    });
    const products = await repository.list("products");
    res.json([...totals].map(([productId, quantity]) => ({
      productId, name: products.find(product => product.id === productId)?.name || "Producto eliminado", quantity
    })).sort((a, b) => b.quantity - a.quantity));
  });
  router.get("/reports/income", auth, allow("Administrador"), async (req, res) => {
    const month = String(req.query.month || new Date().toISOString().slice(0, 7));
    const sales = (await repository.list("sales")).filter(sale => sale.status !== "Anulada" && String(sale.date).slice(0, 7) === month);
    res.json({ month, total: sales.reduce((sum, sale) => sum + Number(sale.total || 0), 0), sales: sales.length });
  });
  router.get("/reports/sales", auth, allow("Administrador"), async (req, res) => res.json(await repository.list("sales")));
  router.get("/reports/purchases", auth, allow("Administrador"), async (req, res) => res.json(await repository.list("purchases")));
  router.get("/reports/inventory", auth, allow("Administrador", "Empleado"), async (req, res) => res.json(await repository.list("products")));
  router.get("/reports/alerts", auth, allow("Administrador", "Empleado"), async (req, res) => {
    const soon = new Date(); soon.setDate(soon.getDate() + 60);
    const products = await repository.list("products");
    res.json({
      lowStock: products.filter(p => p.quantity <= p.minStock),
      expiring: products.filter(p => p.expirationDate && new Date(p.expirationDate) <= soon)
    });
  });
  router.get("/config/status", auth, allow("Administrador"), (req, res) =>
    res.json({ storage: repository.driver || "in-memory", databaseConnection: repository.driver === "mariadb", bcrypt: true }));

  return router;
}

module.exports = { createApiRouter };
