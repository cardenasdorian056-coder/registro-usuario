const crypto = require("crypto");

function authenticate(repository) {
  return async (req, res, next) => {
    const token = req.header("authorization")?.replace(/^Bearer\s+/i, "");
    req.user = token ? await repository.getSession(token) : null;
    if (!req.user) return res.status(401).json({ error: "Autenticacion requerida" });
    if (!req.user.active) return res.status(403).json({ error: "Usuario desactivado" });
    next();
  };
}

function requireEditPassword(req, res, next) {
  const expected = Buffer.from(process.env.EDIT_CONFIRMATION_PASSWORD || "1234");
  const provided = Buffer.from(req.header("x-edit-password") || "");
  const valid = expected.length === provided.length && crypto.timingSafeEqual(expected, provided);
  if (!valid) return res.status(403).json({ error: "Contrasena de confirmacion incorrecta" });
  next();
}

function allow(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: "No tiene permisos para realizar esta accion" });
    }
    next();
  };
}

module.exports = { authenticate, allow, requireEditPassword };
