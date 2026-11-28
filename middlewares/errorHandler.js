function errorHandler(err, req, res, next) {
  const status = err.status || 500;
  const message = err.status ? err.message : err.type === "entity.too.large"
    ? "La imagen o los datos enviados superan el limite permitido"
    : "Error interno del servidor";
  res.status(status).json({ error: message });
}

module.exports = { errorHandler };
