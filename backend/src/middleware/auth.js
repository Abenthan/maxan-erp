const jwt = require("jsonwebtoken");
const { JWT_SECRET } = require("../config/auth");

function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Token de acceso requerido" });
  }
  const token = authHeader.split(" ")[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    // Cuentas solo con roles de cliente (Cliente Tienda / Cliente Helpdesk): sin acceso al ERP.
    // 403 y no 401: con 401 el frontend redirigiría al login SSO y este de vuelta, en bucle.
    // Tokens anteriores sin el campo `interno` se siguen aceptando.
    if (decoded.interno === false) {
      return res.status(403).json({ error: "Esta cuenta es de cliente y no tiene acceso al ERP", code: "SIN_ACCESO_ERP" });
    }
    req.user = decoded;
    next();
  } catch {
    return res.status(401).json({ error: "Token inválido o expirado" });
  }
}

function authorize(...permisosRequeridos) {
  return (req, res, next) => {
    if (!req.user || !req.user.permisos) {
      return res.status(403).json({ error: "Acceso denegado" });
    }
    const tienePermiso = permisosRequeridos.some((p) => req.user.permisos.includes(p));
    if (!tienePermiso) {
      return res.status(403).json({ error: "No tienes permiso para esta acción" });
    }
    next();
  };
}

module.exports = { authenticate, authorize };
