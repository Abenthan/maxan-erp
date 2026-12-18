const bcrypt = require("bcrypt");

function getPool(req) {
  return req.app.locals.pool;
}

// Rol de los usuarios de empresas cliente (portal soporte.maxansistemas.com).
// Solo ven datos de su empresa (tercero_id): exige empresa.
// Los roles de cliente (usuarios.roles.externo = true, p. ej. Cliente Tienda y
// Cliente Helpdesk) se combinan entre sí, pero nunca con roles internos, para
// que un cliente no reciba permisos del ERP.
const ROL_CLIENTE_HELPDESK = "Cliente Helpdesk";

const CAMPOS_USUARIO = `u.id, u.empresa_id, e.nombre AS empresa_nombre, u.username, u.email, u.nombres, u.apellidos, u.activo, u.created_at,
              u.tercero_id, t.razon_social AS tercero_nombre, u.contacto_id, c.nombre AS contacto_nombre,
              COALESCE(json_agg(json_build_object('id', r.id, 'nombre', r.nombre)) FILTER (WHERE r.id IS NOT NULL), '[]') AS roles`;

const FROM_USUARIO = `FROM usuarios.usuarios u
       JOIN usuarios.empresas e ON e.id = u.empresa_id
       LEFT JOIN generales.terceros t ON t.id = u.tercero_id
       LEFT JOIN generales.contactos c ON c.id = u.contacto_id
       LEFT JOIN usuarios.usuarios_roles ur ON ur.usuario_id = u.id
       LEFT JOIN usuarios.roles r ON r.id = ur.rol_id`;

function idONull(v) {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : NaN;
}

// Valida empresa cliente y contacto del usuario. Devuelve un mensaje de error o null.
async function validarEmpresaContacto(pool, terceroId, contactoId) {
  if (Number.isNaN(terceroId) || Number.isNaN(contactoId)) return "Empresa o contacto inválido";
  if (contactoId && !terceroId) return "Para asignar un contacto primero selecciona la empresa";
  if (terceroId) {
    const t = await pool.query("SELECT 1 FROM generales.terceros WHERE id = $1", [terceroId]);
    if (t.rows.length === 0) return "La empresa seleccionada no existe";
  }
  if (contactoId) {
    const c = await pool.query("SELECT cliente_id FROM generales.contactos WHERE id = $1", [contactoId]);
    if (c.rows.length === 0) return "El contacto seleccionado no existe";
    if (Number(c.rows[0].cliente_id) !== terceroId) return "El contacto no pertenece a la empresa seleccionada";
  }
  return null;
}

async function list(req, res) {
  const pool = getPool(req);
  try {
    const result = await pool.query(
      `SELECT ${CAMPOS_USUARIO}, u.updated_at
       ${FROM_USUARIO}
       GROUP BY u.id, e.nombre, t.razon_social, c.nombre
       ORDER BY u.created_at DESC`
    );
    res.json(result.rows);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}

async function getById(req, res) {
  const pool = getPool(req);
  try {
    const { id } = req.params;
    const result = await pool.query(
      `SELECT ${CAMPOS_USUARIO}
       ${FROM_USUARIO}
       WHERE u.id = $1
       GROUP BY u.id, e.nombre, t.razon_social, c.nombre`,
      [id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Usuario no encontrado" });
    }
    res.json(result.rows[0]);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}

async function create(req, res) {
  const pool = getPool(req);
  try {
    const { empresa_id, username, email, password, nombres, apellidos, activo } = req.body;
    if (!username || !email || !password || !nombres || !apellidos) {
      return res.status(400).json({ error: "Campos requeridos: username, email, password, nombres, apellidos" });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: "La contraseña debe tener al menos 6 caracteres" });
    }
    const terceroId = idONull(req.body.tercero_id);
    const contactoId = idONull(req.body.contacto_id);
    const errorVinculo = await validarEmpresaContacto(pool, terceroId, contactoId);
    if (errorVinculo) return res.status(400).json({ error: errorVinculo });

    const password_hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO usuarios.usuarios (empresa_id, username, email, password_hash, nombres, apellidos, activo, tercero_id, contacto_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [empresa_id || req.user.empresa_id, username, email, password_hash, nombres, apellidos, activo !== false, terceroId, contactoId]
    );
    res.status(201).json({ success: true, usuario_id: result.rows[0].id });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ error: "El nombre de usuario o email ya está registrado" });
    }
    res.status(500).json({ error: error.message });
  }
}

async function update(req, res) {
  const pool = getPool(req);
  try {
    const { id } = req.params;
    const { username, email, nombres, apellidos, activo, password } = req.body;

    const sets = [];
    const vals = [];
    let idx = 1;

    if (username !== undefined) { sets.push(`username = $${idx++}`); vals.push(username); }
    if (email !== undefined) { sets.push(`email = $${idx++}`); vals.push(email); }
    if (nombres !== undefined) { sets.push(`nombres = $${idx++}`); vals.push(nombres); }
    if (apellidos !== undefined) { sets.push(`apellidos = $${idx++}`); vals.push(apellidos); }
    if (activo !== undefined) { sets.push(`activo = $${idx++}`); vals.push(activo); }
    if (req.body.tercero_id !== undefined || req.body.contacto_id !== undefined) {
      const actual = await pool.query("SELECT tercero_id, contacto_id FROM usuarios.usuarios WHERE id = $1", [id]);
      if (actual.rows.length === 0) return res.status(404).json({ error: "Usuario no encontrado" });
      const terceroId = req.body.tercero_id !== undefined ? idONull(req.body.tercero_id) : actual.rows[0].tercero_id;
      // Si cambia la empresa y no llega contacto, el contacto anterior ya no aplica.
      const contactoId = req.body.contacto_id !== undefined
        ? idONull(req.body.contacto_id)
        : (terceroId === actual.rows[0].tercero_id ? actual.rows[0].contacto_id : null);
      const errorVinculo = await validarEmpresaContacto(pool, terceroId, contactoId);
      if (errorVinculo) return res.status(400).json({ error: errorVinculo });
      if (!terceroId) {
        const esCliente = await pool.query(
          `SELECT 1 FROM usuarios.usuarios_roles ur JOIN usuarios.roles r ON r.id = ur.rol_id
           WHERE ur.usuario_id = $1 AND r.nombre = $2`,
          [id, ROL_CLIENTE_HELPDESK]
        );
        if (esCliente.rows.length > 0) {
          return res.status(400).json({ error: `Un usuario con rol ${ROL_CLIENTE_HELPDESK} debe tener empresa` });
        }
      }
      sets.push(`tercero_id = $${idx++}`); vals.push(terceroId);
      sets.push(`contacto_id = $${idx++}`); vals.push(contactoId);
    }
    if (password) {
      if (password.length < 6) return res.status(400).json({ error: "La contraseña debe tener al menos 6 caracteres" });
      const hash = await bcrypt.hash(password, 10);
      sets.push(`password_hash = $${idx++}`);
      vals.push(hash);
    }

    if (sets.length === 0) return res.status(400).json({ error: "No hay campos para actualizar" });

    vals.push(id);
    await pool.query(`UPDATE usuarios.usuarios SET ${sets.join(", ")} WHERE id = $${idx}`, vals);
    res.json({ success: true });
  } catch (error) {
    if (error.code === "23505") {
      return res.status(409).json({ error: "El nombre de usuario o email ya está registrado" });
    }
    res.status(500).json({ error: error.message });
  }
}

async function remove(req, res) {
  const pool = getPool(req);
  try {
    const { id } = req.params;
    if (Number(id) === req.user.id) {
      return res.status(400).json({ error: "No puedes eliminarte a ti mismo" });
    }
    await pool.query("DELETE FROM usuarios.usuarios WHERE id = $1", [id]);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
}

async function assignRoles(req, res) {
  const pool = getPool(req);
  const { id } = req.params;
  const roleIds = Array.isArray(req.body.roles) ? req.body.roles.map(Number) : null;
  if (!roleIds || roleIds.some((r) => !Number.isInteger(r))) {
    return res.status(400).json({ error: "roles debe ser una lista de ids" });
  }

  // Un solo cliente del pool: BEGIN/COMMIT sobre pool.query puede caer en conexiones distintas.
  const client = await pool.connect();
  try {
    const elegidos = (await client.query(
      "SELECT id, nombre, externo FROM usuarios.roles WHERE id = ANY($1::int[])",
      [roleIds]
    )).rows;
    if (elegidos.length !== new Set(roleIds).size) {
      return res.status(400).json({ error: "Alguno de los roles no existe" });
    }
    const externos = elegidos.filter((r) => r.externo);
    if (externos.length > 0 && externos.length < elegidos.length) {
      return res.status(400).json({
        error: `Los roles de cliente (${externos.map((r) => r.nombre).join(", ")}) no se pueden combinar con roles del equipo Maxan`,
      });
    }
    if (elegidos.some((r) => r.nombre === ROL_CLIENTE_HELPDESK)) {
      const u = await client.query("SELECT tercero_id FROM usuarios.usuarios WHERE id = $1", [id]);
      if (u.rows.length === 0) return res.status(404).json({ error: "Usuario no encontrado" });
      if (!u.rows[0].tercero_id) {
        return res.status(400).json({ error: `Asigna la empresa del usuario antes de darle el rol ${ROL_CLIENTE_HELPDESK}` });
      }
    }

    await client.query("BEGIN");
    await client.query("DELETE FROM usuarios.usuarios_roles WHERE usuario_id = $1", [id]);
    for (const rolId of new Set(roleIds)) {
      await client.query(
        "INSERT INTO usuarios.usuarios_roles (usuario_id, rol_id) VALUES ($1, $2)",
        [id, rolId]
      );
    }
    await client.query("COMMIT");
    res.json({ success: true });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    res.status(500).json({ error: error.message });
  } finally {
    client.release();
  }
}

module.exports = { list, getById, create, update, remove, assignRoles };
