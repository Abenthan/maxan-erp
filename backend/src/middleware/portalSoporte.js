const jwt = require("jsonwebtoken");
const { JWT_SECRET } = require("../config/auth");

// Autenticación del portal de clientes (soporte.maxansistemas.com).
//
// No usa `authenticate` del ERP (que rechaza las cuentas de cliente). Del token
// solo se toma el id del usuario: empresa, contacto y permisos se leen de la BD
// en cada petición, para que un cambio de empresa o la pérdida de acceso apliquen
// de inmediato (el token dura 8 h). La empresa NUNCA sale de parámetros de la
// petición: todas las consultas del portal filtran por req.portal.tercero_id.
async function autenticarPortal(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Token de acceso requerido" });
  }
  let decoded;
  try {
    decoded = jwt.verify(authHeader.split(" ")[1], JWT_SECRET);
  } catch {
    return res.status(401).json({ error: "Token inválido o expirado" });
  }

  try {
    const result = await req.app.locals.pool.query(
      `SELECT u.id, u.username, u.email, u.nombres, u.apellidos,
              u.tercero_id, t.razon_social AS tercero_nombre,
              u.contacto_id, c.nombre AS contacto_nombre,
              COALESCE(
                (SELECT array_agg(DISTINCT p.codigo)
                 FROM usuarios.usuarios_roles ur
                 JOIN usuarios.roles_permisos rp ON rp.rol_id = ur.rol_id
                 JOIN usuarios.permisos p ON p.id = rp.permiso_id
                 WHERE ur.usuario_id = u.id AND p.codigo LIKE 'soporte.%'),
                '{}'
              ) AS permisos
       FROM usuarios.usuarios u
       LEFT JOIN generales.terceros t ON t.id = u.tercero_id
       LEFT JOIN generales.contactos c ON c.id = u.contacto_id
       WHERE u.id = $1 AND u.activo = true`,
      [decoded.id]
    );
    const usuario = result.rows[0];
    if (!usuario) return res.status(401).json({ error: "Usuario no encontrado o inactivo" });
    if (!usuario.permisos.includes("soporte.acceso")) {
      return res.status(403).json({ error: "Tu cuenta no tiene acceso al portal de soporte", code: "SIN_ACCESO_SOPORTE" });
    }
    if (!usuario.tercero_id) {
      return res.status(403).json({ error: "Tu cuenta no tiene una empresa asignada. Comunícate con Maxan Sistemas.", code: "SIN_EMPRESA" });
    }
    req.portal = usuario;
    next();
  } catch (error) {
    next(error);
  }
}

// Permiso soporte.* leído de la BD por autenticarPortal (no del token).
function permitirPortal(permiso) {
  return (req, res, next) => {
    if (!req.portal?.permisos.includes(permiso)) {
      return res.status(403).json({ error: "No tienes permiso para esta acción" });
    }
    next();
  };
}

module.exports = { autenticarPortal, permitirPortal };
