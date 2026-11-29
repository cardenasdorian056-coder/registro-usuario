const test = require("node:test");
const assert = require("node:assert/strict");
const { createRepository } = require("../../repositories/inMemoryRepository");
const { createBusinessService } = require("../../services/businessService");

test("venta rechaza cantidades superiores al inventario", async () => {
  const repository = createRepository(true); await repository.init();
  const service = createBusinessService(repository);
  await assert.rejects(
    service.createSale({ customerId: "cus-1", items: [{ productId: "prd-1", quantity: 999 }] }, { id: "usr-admin", name: "Administrador demostracion" }),
    /Inventario insuficiente/
  );
});

test("compra actualiza inventario y registra movimiento", async () => {
  const repository = createRepository(true); await repository.init();
  const service = createBusinessService(repository);
  const before = repository.get("products", "prd-1").quantity;
  await service.createPurchase({ supplierId: "sup-1", items: [{ productId: "prd-1", quantity: 2 }], reason: "Prueba" }, { id: "usr-admin", name: "Administrador demostracion" });
  assert.equal(repository.get("products", "prd-1").quantity, before + 2);
  assert.equal(repository.list("movements").length, 1);
});

test("cita evita el mismo profesional, fecha y hora", async () => {
  const repository = createRepository(true); await repository.init();
  const service = createBusinessService(repository);
  await assert.rejects(service.createAppointment({ customerName: "Otra persona", professional: "Optometra demostrativo", date: new Date().toISOString().slice(0, 10), time: "09:00", status: "Pendiente" }), /ya tiene una cita/);
});

test("venta combina productos repetidos y descuenta existencias por la cantidad total", async () => {
  const repository = createRepository(true); await repository.init();
  const service = createBusinessService(repository);
  const before = repository.get("products", "prd-1").quantity;
  const sale = await service.createSale({
    customerId: "cus-1",
    items: [{ productId: "prd-1", quantity: 2 }, { productId: "prd-1", quantity: 3 }]
  }, { id: "usr-admin", name: "Administrador demostracion" });
  assert.equal(sale.items.length, 1);
  assert.equal(sale.items[0].quantity, 5);
  assert.equal(sale.total, 25000);
  assert.equal(repository.get("products", "prd-1").quantity, before - 5);
});

test("anular venta y compra revierte stock una sola vez", async () => {
  const repository = createRepository(true); await repository.init();
  const service = createBusinessService(repository);
  const user = { id: "usr-admin", name: "Administrador demostracion" };
  const before = repository.get("products", "prd-1").quantity;

  const sale = await service.createSale({ customerId: "cus-1", items: [{ productId: "prd-1", quantity: 2 }] }, user);
  await service.annulSale(sale.id);
  assert.equal(repository.get("products", "prd-1").quantity, before);
  await assert.rejects(service.annulSale(sale.id), /ya esta anulada/);

  const purchase = await service.createPurchase({ supplierId: "sup-1", items: [{ productId: "prd-1", quantity: 4 }] }, user);
  await service.annulPurchase(purchase.id);
  assert.equal(repository.get("products", "prd-1").quantity, before);
  await assert.rejects(service.annulPurchase(purchase.id), /ya esta anulada/);
});

test("fallo dentro de una transaccion en memoria revierte todas las escrituras", async () => {
  const repository = createRepository(true); await repository.init();
  const before = repository.get("products", "prd-1").quantity;
  await assert.rejects(repository.transaction(async () => {
    repository.update("products", "prd-1", { quantity: before - 7 });
    repository.add("movements", { productId: "prd-1", quantity: 7 });
    throw new Error("forzar rollback");
  }), /forzar rollback/);
  assert.equal(repository.get("products", "prd-1").quantity, before);
  assert.equal(repository.list("movements").length, 0);
});
