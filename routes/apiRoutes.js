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
  router.post("/auth/logout", auth, (req, res) => {
    const token = req.header("authorization").replace(/^Bearer\s+/i, "");
    repository.deleteSession(token);
    res.json({ message: "Sesion cerrada" });
  });
  router.get("/auth/me", auth, (req, res) => res.json({ user: service.publicUser(req.user) }));
  router.get("/profile", auth, (req, res) => res.json({ user: service.publicUser(req.user) }));
  router.put("/profile", auth, requireEditPassword, (req, res, next) => {
    try {
      const changes = {};
      ["name", "email", "photo"].forEach(key => {
        if (req.body[key] !== undefined) changes[key] = req.body[key];
      });
      res.json({ user: service.updateUser(req.user.id, changes) });
    } catch (error) { next(error); }
  });

  router.get("/public/appointments", (req, res) => {
    const today = new Date().toISOString().slice(0, 10);
    const appointments = repository.list("appointments")
      .filter(appointment => appointment.date >= today && appointment.status !== "Cancelada")
      .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
      .map(({ date, time, professional, status }) => ({ date, time, professional, status }));
    res.json(appointments);
  });

  router.post("/registration-requests", async (req, res, next) => {
    try { res.status(201).json(await service.requestRegistration(req.body)); } catch (error) { next(error); }
  });
  router.get("/registration-requests", auth, allow("Administrador"), (req, res) =>
    res.json(repository.list("registrationRequests", req.query)));
  router.post("/registration-requests/:id/decision", auth, allow("Administrador"), async (req, res, next) => {
    try { res.json(await service.resolveRegistration(req.params.id, req.body.decision)); } catch (error) { next(error); }
  });

  router.get("/users", auth, allow("Administrador"), (req, res) =>
    res.json(repository.list("users").map(service.publicUser)));
  router.post("/users", auth, allow("Administrador"), async (req, res, next) => {
    try { res.status(201).json(await service.createUser(req.body)); } catch (error) { next(error); }
  });
  router.put("/users/:id", auth, allow("Administrador"), requireEditPassword, (req, res, next) => {
    try { res.json(service.updateUser(req.params.id, req.body)); } catch (error) { next(error); }
  });
  router.delete("/users/:id", auth, allow("Administrador"), requireEditPassword, (req, res, next) => {
    try {
      assert(req.params.id !== req.user.id, "No puedes eliminar tu propio usuario", 409);
      assert(repository.remove("users", req.params.id), "Usuario no encontrado", 404);
      res.json({ message: "Usuario eliminado" });
    } catch (error) { next(error); }
  });

  router.get("/customers", auth, allow("Administrador", "Empleado", "Enfermera"), (req, res) =>
    res.json(repository.list("customers", req.query)));
  router.post("/customers", auth, allow("Administrador", "Empleado"), (req, res, next) => {
    try {
      assert(requiredText(req.body.name), "El nombre es obligatorio");
      assert(/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(req.body.email || ""), "Correo invalido");
      res.status(201).json(repository.add("customers", { ...req.body, active: req.body.active !== false }));
    } catch (error) { next(error); }
  });
  router.put("/customers/:id", auth, allow("Administrador", "Empleado"), requireEditPassword, (req, res, next) => {
    try {
      assert(repository.get("customers", req.params.id), "Cliente no encontrado", 404);
      res.json(repository.update("customers", req.params.id, req.body));
    } catch (error) { next(error); }
  });
  router.delete("/customers/:id", auth, allow("Administrador", "Empleado"), requireEditPassword, (req, res, next) => {
    try {
      assert(repository.remove("customers", req.params.id), "Cliente no encontrado", 404);
      res.json({ message: "Cliente eliminado" });
    } catch (error) { next(error); }
  });

  router.get("/categories", auth, (req, res) => res.json(repository.list("categories")));
  router.get("/catalog", (req, res) => res.json(repository.list("products", req.query).filter(p => p.active)));
  router.post("/catalog/requests", auth, allow("Cliente"), (req, res, next) => {
    try {
      const product = repository.get("products", req.body.productId); assert(product, "Producto no encontrado", 404);
      assert(Number.isInteger(Number(req.body.quantity)) && Number(req.body.quantity) > 0, "Cantidad invalida");
      assert(product.quantity >= Number(req.body.quantity), "Producto sin disponibilidad suficiente", 409);
      res.status(201).json(repository.add("productRequests", { productId: product.id, productName: product.name, quantity: Number(req.body.quantity), customerId: req.user.id, status: "Pendiente", date: new Date().toISOString() }));
    } catch (error) { next(error); }
  });
  router.get("/catalog/requests", auth, allow("Administrador", "Empleado", "Cliente"), (req, res) => {
    const requests = repository.list("productRequests");
    res.json(req.user.role === "Cliente" ? requests.filter(r => r.customerId === req.user.id) : requests);
  });

  router.get("/products", auth, allow("Administrador", "Empleado", "Enfermera"), (req, res) => {
    const products = repository.list("products", req.query);
    res.json(req.user.role === "Administrador" ? products : products.map(({ id, code, name, category, salePrice, quantity, minStock, expirationDate, active }) => ({ id, code, name, category, salePrice, quantity, minStock, expirationDate, active })));
  });
  router.post("/products", auth, allow("Administrador"), (req, res, next) => {
    try { Promise.resolve(service.createProduct(req.body)).then(row => res.status(201).json(row)).catch(next); } catch (error) { next(error); }
  });
  router.put("/products/:id", auth, allow("Administrador"), requireEditPassword, (req, res, next) => {
    try { res.json(service.updateProduct(req.params.id, req.body)); } catch (error) { next(error); }
  });
  router.delete("/products/:id", auth, allow("Administrador"), requireEditPassword, (req, res, next) => {
    try {
      assert(repository.remove("products", req.params.id), "Producto no encontrado", 404);
      res.json({ message: "Producto eliminado" });
    } catch (error) { next(error); }
  });

  router.get("/suppliers", auth, allow("Administrador", "Empleado"), (req, res) => res.json(repository.list("suppliers", req.query)));
  router.post("/suppliers", auth, allow("Administrador"), (req, res, next) => {
    try {
      assert(requiredText(req.body.name), "El nombre es obligatorio");
      res.status(201).json(repository.add("suppliers", { ...req.body, active: req.body.active !== false }));
    } catch (error) { next(error); }
  });
  router.put("/suppliers/:id", auth, allow("Administrador"), requireEditPassword, (req, res, next) => {
    try {
      assert(repository.get("suppliers", req.params.id), "Proveedor no encontrado", 404);
      res.json(repository.update("suppliers", req.params.id, req.body));
    } catch (error) { next(error); }
  });
  router.delete("/suppliers/:id", auth, allow("Administrador"), requireEditPassword, (req, res, next) => {
    try {
      assert(repository.remove("suppliers", req.params.id), "Proveedor no encontrado", 404);
      res.json({ message: "Proveedor eliminado" });
    } catch (error) { next(error); }
  });

  router.get("/purchases", auth, allow("Administrador", "Empleado"), (req, res) => res.json(repository.list("purchases", req.query)));
  router.post("/purchases", auth, allow("Administrador", "Empleado"), (req, res, next) => {
    try { res.status(201).json(service.createPurchase(req.body, req.user)); } catch (error) { next(error); }
  });
  router.get("/sales", auth, allow("Administrador", "Empleado", "Enfermera"), (req, res) => res.json(repository.list("sales", req.query)));
  router.post("/sales", auth, allow("Administrador", "Empleado", "Enfermera"), (req, res, next) => {
    try { res.status(201).json(service.createSale(req.body, req.user)); } catch (error) { next(error); }
  });
  router.get("/movements", auth, allow("Administrador", "Empleado"), (req, res) => res.json(repository.list("movements", req.query)));
  router.post("/movements", auth, allow("Administrador", "Empleado"), (req, res, next) => {
    try { res.status(201).json(service.adjustInventory(req.body.productId, req.body.quantity, req.body.type, req.body.reason, req.user)); } catch (error) { next(error); }
  });

  router.get("/appointments", auth, allow("Administrador", "Empleado", "Enfermera"), (req, res) => {
    const appointments = repository.list("appointments", req.query);
    res.json(appointments);
  });
  router.post("/appointments", auth, allow("Administrador", "Empleado", "Enfermera"), (req, res, next) => {
    try { res.status(201).json(service.createAppointment({ ...req.body, status: req.body.status || "Pendiente" })); } catch (error) { next(error); }
  });
  router.put("/appointments/:id", auth, allow("Administrador", "Empleado", "Enfermera"), requireEditPassword, (req, res, next) => {
    try {
      res.json(service.updateAppointment(req.params.id, req.body));
    } catch (error) { next(error); }
  });
  router.delete("/appointments/:id", auth, allow("Administrador", "Empleado", "Enfermera"), requireEditPassword, (req, res, next) => {
    try {
      assert(repository.remove("appointments", req.params.id), "Cita no encontrada", 404);
      res.json({ message: "Cita eliminada" });
    } catch (error) { next(error); }
  });

  router.get("/dashboard", auth, allow("Administrador", "Empleado", "Enfermera"), (req, res) => {
    const products = repository.list("products");
    const now = new Date();
    const soon = new Date(now); soon.setDate(now.getDate() + 60);
    const appointments = repository.list("appointments");
    const summary = {
      totalProducts: products.length,
      availableProducts: products.filter(p => p.quantity > 0).length,
      lowStockProducts: products.filter(p => p.quantity <= p.minStock).length,
      expiringProducts: products.filter(p => p.expirationDate && new Date(p.expirationDate) <= soon).length,
      totalSales: repository.list("sales").length,
      pendingAppointments: appointments.filter(a => a.status === "Pendiente").length
    };
    if (req.user.role === "Administrador") {
      summary.purchaseCount = repository.list("purchases").length;
      summary.pendingRequests = repository.list("registrationRequests").filter(r => r.status === "Pendiente").length;
    }
    res.json(summary);
  });

  router.get("/dashboard/analytics", auth, allow("Administrador", "Empleado", "Enfermera"), (req, res) => {
    const sales = repository.list("sales");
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
      const users = repository.list("users");
      const customers = repository.list("customers");
      analytics.topEmployee = [...employeeSales.values()]
        .map(row => ({ ...row, name: users.find(user => user.id === row.employeeId)?.name || "Usuario eliminado" }))
        .sort((a, b) => b.salesCount - a.salesCount || b.revenue - a.revenue)[0] || null;
      analytics.frequentCustomer = [...customerSales.values()]
        .map(row => ({ ...row, name: customers.find(customer => customer.id === row.customerId)?.name || "Cliente eliminado" }))
        .sort((a, b) => b.visits - a.visits)[0] || null;
    }
    res.json(analytics);
  });

  router.get("/reports/sales", auth, allow("Administrador"), (req, res) => res.json(repository.list("sales")));
  router.get("/reports/purchases", auth, allow("Administrador"), (req, res) => res.json(repository.list("purchases")));
  router.get("/reports/inventory", auth, allow("Administrador", "Empleado"), (req, res) => res.json(repository.list("products")));
  router.get("/reports/alerts", auth, allow("Administrador", "Empleado"), (req, res) => {
    const soon = new Date(); soon.setDate(soon.getDate() + 60);
    const products = repository.list("products");
    res.json({
      lowStock: products.filter(p => p.quantity <= p.minStock),
      expiring: products.filter(p => p.expirationDate && new Date(p.expirationDate) <= soon)
    });
  });
  router.get("/config/status", auth, allow("Administrador"), (req, res) =>
    res.json({ storage: "in-memory", databaseConnection: false, bcrypt: true }));

  return router;
}

module.exports = { createApiRouter };
