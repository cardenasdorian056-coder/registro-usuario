const test = require("node:test");
const assert = require("node:assert/strict");
const { createRepository } = require("../../repositories/inMemoryRepository");
const { createBusinessService } = require("../../services/businessService");

test("venta rechaza cantidades superiores al inventario", async () => {
  const repository = createRepository(true); await repository.init();
  const service = createBusinessService(repository);
  assert.throws(
    () => service.createSale({ customerId: "cus-1", items: [{ productId: "prd-1", quantity: 999 }] }, { id: "usr-admin", name: "Administrador demostracion" }),
    /Inventario insuficiente/
  );
});

test("compra actualiza inventario y registra movimiento", async () => {
  const repository = createRepository(true); await repository.init();
  const service = createBusinessService(repository);
  const before = repository.get("products", "prd-1").quantity;
  service.createPurchase({ supplierId: "sup-1", items: [{ productId: "prd-1", quantity: 2 }], reason: "Prueba" }, { id: "usr-admin", name: "Administrador demostracion" });
  assert.equal(repository.get("products", "prd-1").quantity, before + 2);
  assert.equal(repository.list("movements").length, 1);
});

test("cita evita el mismo profesional, fecha y hora", async () => {
  const repository = createRepository(true); await repository.init();
  const service = createBusinessService(repository);
  assert.throws(() => service.createAppointment({ customerName: "Otra persona", professional: "Optometra demostrativo", date: new Date().toISOString().slice(0, 10), time: "09:00", status: "Pendiente" }), /ya tiene una cita/);
});
