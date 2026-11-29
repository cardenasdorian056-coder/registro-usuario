const test = require("node:test");
const assert = require("node:assert/strict");

test("MariaDB conserva consistencia en ventas, compras y rollback", {
  skip: process.env.RUN_MYSQL_INTEGRATION !== "1"
}, async () => {
  require("dotenv").config();
  const { getPool } = require("../../config/db");
  const { createMySqlRepository } = require("../../repositories/mysqlRepository");
  const { createBusinessService } = require("../../services/businessService");
  const pool = getPool();

  try {
    const repository = createMySqlRepository(pool);
    const service = createBusinessService(repository);
    await repository.init();

    const product = await repository.get("products", "prd-1");
    const supplier = await repository.get("suppliers", "sup-1");
    const user = await repository.get("users", "usr-admin");
    assert.ok(product && supplier?.active && user?.active, "Importa los datos demostrativos antes de ejecutar esta prueba");
    const startingStock = product.quantity;
    const before = await Promise.all(["sales", "purchases", "movements"].map(async name => (await repository.list(name)).length));
    const document = `T${Date.now()}`;

    await assert.rejects(repository.transaction(async () => {
      const customer = await repository.add("customers", {
        name: "Cliente temporal de prueba", document, phone: "3000000000", active: true
      });
      const sale = await service.createSale({
        customerId: customer.id,
        items: [{ productId: product.id, quantity: 2 }, { productId: product.id, quantity: 1 }]
      }, user);
      assert.equal(sale.total, Number(product.salePrice) * 3);
      assert.equal(sale.items.length, 1);
      assert.equal(sale.items[0].quantity, 3);
      assert.equal((await repository.get("products", product.id)).quantity, startingStock - 3);
      const editedSale = await service.updateSale(sale.id, {
        customerId: customer.id,
        items: [{ productId: product.id, quantity: 1 }]
      }, user);
      assert.equal(editedSale.items[0].quantity, 1);
      assert.equal((await repository.get("products", product.id)).quantity, startingStock - 1);
      await service.annulSale(sale.id);
      assert.equal((await repository.get("products", product.id)).quantity, startingStock);

      const purchase = await service.createPurchase({
        supplierId: supplier.id,
        items: [{ productId: product.id, quantity: 4 }]
      }, user);
      assert.equal((await repository.get("products", product.id)).quantity, startingStock + 4);
      const editedPurchase = await service.updatePurchase(purchase.id, {
        supplierId: supplier.id,
        items: [{ productId: product.id, quantity: 2 }]
      }, user);
      assert.equal(editedPurchase.items[0].quantity, 2);
      assert.equal((await repository.get("products", product.id)).quantity, startingStock + 2);
      await service.annulPurchase(purchase.id);
      assert.equal((await repository.get("products", product.id)).quantity, startingStock);
      assert.ok((await repository.list("movements")).length >= before[2] + 4);
      throw new Error("forzar rollback de prueba");
    }), /forzar rollback de prueba/);

    assert.equal((await repository.get("products", product.id)).quantity, startingStock);
    assert.equal((await repository.list("customers")).some(customer => customer.document === document), false);
    const after = await Promise.all(["sales", "purchases", "movements"].map(async name => (await repository.list(name)).length));
    assert.deepEqual(after, before);
  } finally {
    await pool.end();
  }
});
