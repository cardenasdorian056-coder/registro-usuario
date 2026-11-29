const test = require("node:test");
const assert = require("node:assert/strict");
const { validateUser, validateProduct, isPassword, positiveInteger, assert: assertRule } = require("../../validators/validators");

test("usuario valida correo, rol y contraseña segura", () => {
  validateUser({ name: "Prueba", email: "prueba@demo.local", cedula: "1000000099", role: "Cliente", password: "Prueba123" });
  assert.equal(isPassword("Prueba123"), true);
  assert.throws(() => validateUser({ name: "", email: "mal", role: "Otro" }), /obligatorio|electronico|valido|Rol/i);
});

test("producto requiere datos numericos validos", () => {
  validateProduct({ code: "P-1", name: "Producto", category: "Medicamentos", purchasePrice: 100, salePrice: 150, quantity: 5, minStock: 2 });
  assert.throws(() => validateProduct({ code: "", name: "", category: "", purchasePrice: -1, salePrice: -1, quantity: -1, minStock: -1 }));
});

test("cantidad y regla de dominio usan enteros positivos", () => {
  assert.equal(positiveInteger("3"), true);
  assert.equal(positiveInteger("1.5"), false);
  assert.throws(() => assertRule(false, "Error de prueba"), /Error de prueba/);
});
