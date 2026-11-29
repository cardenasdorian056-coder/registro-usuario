function errorHandler(err, req, res, next) {
  const databaseConflict = ["ER_DUP_ENTRY", "ER_ROW_IS_REFERENCED_2", "ER_NO_REFERENCED_ROW_2", "ER_LOCK_DEADLOCK", "ER_LOCK_WAIT_TIMEOUT"].includes(err.code);
  const status = err.status || (databaseConflict ? 409 : 500);
  const message = err.status || databaseConflict ? (err.status ? err.message : "El registro entra en conflicto con datos existentes") : err.type === "entity.too.large"
    ? "La imagen o los datos enviados superan el limite permitido"
    : "Error interno del servidor";
  res.status(status).json({ error: message });
}

module.exports = { errorHandler };
