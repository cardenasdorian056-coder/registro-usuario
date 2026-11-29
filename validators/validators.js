const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || ""));
const requiredText = (value) => typeof value === "string" && value.trim().length > 0;
const nonNegativeNumber = (value) => Number.isFinite(Number(value)) && Number(value) >= 0;
const positiveInteger = (value) => Number.isInteger(Number(value)) && Number(value) > 0;
const isPassword = (value) => typeof value === "string" && /^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(value);

function assert(condition, message, status = 400) {
  if (!condition) {
    const error = new Error(message);
    error.status = status;
    throw error;
  }
}

function validateUser(data) {
  assert(requiredText(data.name), "El nombre es obligatorio");
  assert(requiredText(data.cedula), "El numero de cedula es obligatorio");
  assert(isEmail(data.email), "Ingrese un correo electronico valido");
  assert(["Administrador", "Empleado", "Enfermera", "Cliente"].includes(data.role), "Rol invalido");
  if (data.password !== undefined) assert(isPassword(data.password), "La contrasena debe tener 8 caracteres, letras y numeros");
  if (data.photo) {
    assert(typeof data.photo === "string" && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(data.photo), "La foto debe ser JPG, PNG o WebP");
    assert(Buffer.byteLength(data.photo, "utf8") <= 1400000, "La foto no puede superar 1 MB");
  }
}

function validateProduct(data) {
  assert(requiredText(data.code), "El codigo es obligatorio");
  assert(requiredText(data.name), "El nombre es obligatorio");
  assert(requiredText(data.category), "La categoria es obligatoria");
  assert(nonNegativeNumber(data.purchasePrice), "El precio de compra debe ser cero o mayor");
  assert(nonNegativeNumber(data.salePrice), "El precio de venta debe ser cero o mayor");
  assert(nonNegativeNumber(data.quantity), "La cantidad debe ser cero o mayor");
  assert(nonNegativeNumber(data.minStock), "El stock minimo debe ser cero o mayor");
  if (data.supplierId !== undefined) assert(requiredText(data.supplierId), "Debe seleccionar un proveedor");
  if (data.expirationDate && data.entryDate) {
    assert(String(data.expirationDate) >= String(data.entryDate), "La fecha de caducidad no puede ser anterior a la fecha de ingreso");
  }
}

module.exports = { isEmail, requiredText, nonNegativeNumber, positiveInteger, isPassword, assert, validateUser, validateProduct };
