// Portal de clientes (soporte.maxansistemas.com).
//
// Todas las consultas filtran por la empresa del usuario (req.portal.tercero_id,
// puesta por middleware/portalSoporte.js). Un caso, recurso o reporte de otra
// empresa responde 404 (no 403) para no revelar que existe.

const { consultarReporte } = require("../helpdesk/reportesController");

const db = (req) => req.app.locals.pool;
const ESTADOS_ABIERTOS = ["Pendiente", "En Progreso"];
const MAX_TITULO = 255;
const MAX_TEXTO = 10000;

function idValido(v) {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function texto(v) {
  return typeof v === "string" ? v.trim() : "";
}

// Ids de recursos que pertenecen a la empresa (descarta los ajenos o inválidos).
async function recursosDeLaEmpresa(cliente, terceroId, ids) {
  const validos = [...new Set((Array.isArray(ids) ? ids : []).map(idValido).filter(Boolean))];
  if (validos.length === 0) return { validos: [], ajenos: 0 };
  const r = await cliente.query(
    "SELECT id FROM helpdesk.recursos WHERE cliente_id = $1 AND id = ANY($2::int[])",
    [terceroId, validos]
  );
  return { validos: r.rows.map((x) => x.id), ajenos: validos.length - r.rows.length };
}

exports.me = (req, res) => {
  const p = req.portal;
  res.json({
    usuario: { id: p.id, username: p.username, email: p.email, nombres: p.nombres, apellidos: p.apellidos },
    empresa: { id: p.tercero_id, nombre: p.tercero_nombre },
    contacto: p.contacto_id ? { id: p.contacto_id, nombre: p.contacto_nombre } : null,
    permisos: p.permisos,
  });
};

// ---------- Casos ----------

exports.listarCasos = async (req, res, next) => {
  const { estado, q } = req.query;
  const params = [req.portal.tercero_id];
  let sql = `SELECT c.id, c.numero, c.titulo, c.estado, c.fuente, c.created_at, c.updated_at,
                    cat.nombre AS categoria_nombre, cat.color AS categoria_color,
                    u.nombres || ' ' || u.apellidos AS tecnico_nombre,
                    con.nombre AS contacto_nombre,
                    COALESCE(
                      (SELECT json_agg(json_build_object('id', r.id, 'nombre', r.nombre, 'tipo', r.tipo) ORDER BY r.nombre)
                       FROM helpdesk.casos_recursos cr JOIN helpdesk.recursos r ON r.id = cr.recurso_id
                       WHERE cr.caso_id = c.id),
                      '[]'::json
                    ) AS recursos
             FROM helpdesk.casos c
             LEFT JOIN helpdesk.categorias_caso cat ON cat.id = c.categoria_id
             LEFT JOIN usuarios.usuarios u ON u.id = c.tecnico_id
             LEFT JOIN generales.contactos con ON con.id = c.contacto_id
             WHERE c.cliente_id = $1`;
  if (estado === "abiertos") {
    params.push(ESTADOS_ABIERTOS);
    sql += ` AND c.estado = ANY($${params.length}::text[])`;
  } else if (estado) {
    params.push(estado);
    sql += ` AND c.estado = $${params.length}`;
  }
  if (q) {
    params.push(`%${q}%`);
    sql += ` AND (c.titulo ILIKE $${params.length} OR c.numero ILIKE $${params.length} OR c.descripcion ILIKE $${params.length})`;
  }
  sql += " ORDER BY c.created_at DESC";
  try {
    const result = await db(req).query(sql, params);
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
};

exports.obtenerCaso = async (req, res, next) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(404).json({ error: "Caso no encontrado" });
  try {
    const result = await db(req).query(
      `SELECT c.id, c.numero, c.titulo, c.descripcion, c.estado, c.fuente, c.solucion, c.resumen,
              c.created_at, c.updated_at,
              cat.nombre AS categoria_nombre, cat.color AS categoria_color,
              u.nombres || ' ' || u.apellidos AS tecnico_nombre,
              con.nombre AS contacto_nombre,
              COALESCE(
                (SELECT json_agg(json_build_object('id', r.id, 'nombre', r.nombre, 'tipo', r.tipo,
                                                   'marca', r.marca, 'modelo', r.modelo, 'serial', r.serial) ORDER BY r.nombre)
                 FROM helpdesk.casos_recursos cr JOIN helpdesk.recursos r ON r.id = cr.recurso_id
                 WHERE cr.caso_id = c.id),
                '[]'::json
              ) AS recursos,
              COALESCE(
                (SELECT json_agg(json_build_object(
                          'id', d.id, 'tipo', d.tipo, 'color', td.color, 'contenido', d.contenido,
                          'created_at', d.created_at, 'recurso', rd.nombre,
                          'autor', COALESCE(ua.nombres || ' ' || ua.apellidos, 'Sistema'),
                          'es_cliente', (d.creado_por IS NOT NULL AND ua.tercero_id = c.cliente_id))
                         ORDER BY d.created_at)
                 FROM helpdesk.caso_detalles d
                 LEFT JOIN helpdesk.tipos_detalle td ON td.nombre = d.tipo
                 LEFT JOIN usuarios.usuarios ua ON ua.id = d.creado_por
                 LEFT JOIN helpdesk.recursos rd ON rd.id = d.recurso_id
                 WHERE d.caso_id = c.id),
                '[]'::json
              ) AS detalles,
              COALESCE(
                (SELECT json_agg(json_build_object('id', rc.id, 'numeroReporte', rc."numeroReporte", 'created_at', rc.created_at)
                                 ORDER BY rc."numeroReporte")
                 FROM helpdesk.reportes_caso rc WHERE rc."idCaso" = c.id),
                '[]'::json
              ) AS reportes
       FROM helpdesk.casos c
       LEFT JOIN helpdesk.categorias_caso cat ON cat.id = c.categoria_id
       LEFT JOIN usuarios.usuarios u ON u.id = c.tecnico_id
       LEFT JOIN generales.contactos con ON con.id = c.contacto_id
       WHERE c.id = $1 AND c.cliente_id = $2`,
      [id, req.portal.tercero_id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "Caso no encontrado" });
    const caso = result.rows[0];
    caso.puede_comentar = ESTADOS_ABIERTOS.includes(caso.estado);
    res.json(caso);
  } catch (err) {
    next(err);
  }
};

exports.crearCaso = async (req, res, next) => {
  const titulo = texto(req.body.titulo);
  const descripcion = texto(req.body.descripcion);
  if (!titulo) return res.status(400).json({ error: "Escribe un título para el caso" });
  if (titulo.length > MAX_TITULO) return res.status(400).json({ error: `El título admite máximo ${MAX_TITULO} caracteres` });
  if (!descripcion) return res.status(400).json({ error: "Describe el problema o la solicitud" });
  if (descripcion.length > MAX_TEXTO) return res.status(400).json({ error: `La descripción admite máximo ${MAX_TEXTO} caracteres` });

  const p = req.portal;
  const client = await db(req).connect();
  try {
    const { validos, ajenos } = await recursosDeLaEmpresa(client, p.tercero_id, req.body.recurso_ids);
    if (ajenos > 0) return res.status(400).json({ error: "Alguno de los equipos no pertenece a tu empresa" });

    await client.query("BEGIN");
    // Empresa y contacto salen del usuario, nunca del cuerpo de la petición.
    const result = await client.query(
      `INSERT INTO helpdesk.casos (titulo, descripcion, cliente_id, contacto_id, fuente, estado)
       VALUES ($1, $2, $3, $4, 'Web', 'Pendiente')
       RETURNING id, numero, titulo, estado, created_at`,
      [titulo, descripcion, p.tercero_id, p.contacto_id]
    );
    const caso = result.rows[0];
    for (const rid of validos) {
      await client.query(
        "INSERT INTO helpdesk.casos_recursos (caso_id, recurso_id) VALUES ($1, $2) ON CONFLICT DO NOTHING",
        [caso.id, rid]
      );
    }
    await client.query("COMMIT");
    res.status(201).json(caso);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    next(err);
  } finally {
    client.release();
  }
};

exports.comentarCaso = async (req, res, next) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(404).json({ error: "Caso no encontrado" });
  const contenido = texto(req.body.contenido);
  if (!contenido) return res.status(400).json({ error: "Escribe el comentario" });
  if (contenido.length > MAX_TEXTO) return res.status(400).json({ error: `El comentario admite máximo ${MAX_TEXTO} caracteres` });
  try {
    const caso = await db(req).query(
      "SELECT estado FROM helpdesk.casos WHERE id = $1 AND cliente_id = $2",
      [id, req.portal.tercero_id]
    );
    if (caso.rows.length === 0) return res.status(404).json({ error: "Caso no encontrado" });
    if (!ESTADOS_ABIERTOS.includes(caso.rows[0].estado)) {
      return res.status(409).json({ error: "El caso está cerrado. Si necesitas algo más, crea un caso nuevo." });
    }
    const result = await db(req).query(
      `INSERT INTO helpdesk.caso_detalles (caso_id, creado_por, contenido, tipo)
       VALUES ($1, $2, $3, 'Comentario')
       RETURNING id, tipo, contenido, created_at`,
      [id, req.portal.id, contenido]
    );
    const p = req.portal;
    res.status(201).json({ ...result.rows[0], autor: `${p.nombres} ${p.apellidos}`, es_cliente: true });
  } catch (err) {
    next(err);
  }
};

// ---------- Recursos (equipos y servicios) ----------

const CAMPOS_RECURSO = `r.id, r.nombre, r.tipo, r.marca, r.modelo, r.referencia, r.serial, r.procesador,
                        r.memoria_gb, r.almacenamiento_gb, r.sistema_operativo, r.ubicacion, r.descripcion,
                        r.activo, r.atributos, r.created_at, r.updated_at`;

exports.listarRecursos = async (req, res, next) => {
  const { q, tipo } = req.query;
  const params = [req.portal.tercero_id];
  let sql = `SELECT ${CAMPOS_RECURSO},
                    (SELECT count(*)::int FROM helpdesk.casos_recursos cr
                     JOIN helpdesk.casos c ON c.id = cr.caso_id
                     WHERE cr.recurso_id = r.id AND c.estado = ANY($2::text[])) AS casos_abiertos
             FROM helpdesk.recursos r
             WHERE r.cliente_id = $1`;
  params.push(ESTADOS_ABIERTOS);
  if (req.query.incluir_inactivos !== "true") sql += " AND r.activo = true";
  if (tipo) { params.push(tipo); sql += ` AND r.tipo = $${params.length}`; }
  if (q) {
    params.push(`%${q}%`);
    sql += ` AND (r.nombre ILIKE $${params.length} OR r.serial ILIKE $${params.length} OR r.marca ILIKE $${params.length} OR r.modelo ILIKE $${params.length})`;
  }
  sql += " ORDER BY r.tipo, r.nombre";
  try {
    const result = await db(req).query(sql, params);
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
};

exports.obtenerRecurso = async (req, res, next) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(404).json({ error: "Equipo no encontrado" });
  try {
    const result = await db(req).query(
      `SELECT ${CAMPOS_RECURSO},
              COALESCE(
                (SELECT json_agg(json_build_object('id', c.id, 'numero', c.numero, 'titulo', c.titulo,
                                                   'estado', c.estado, 'created_at', c.created_at) ORDER BY c.created_at DESC)
                 FROM helpdesk.casos_recursos cr JOIN helpdesk.casos c ON c.id = cr.caso_id
                 WHERE cr.recurso_id = r.id AND c.cliente_id = r.cliente_id),
                '[]'::json
              ) AS casos
       FROM helpdesk.recursos r
       WHERE r.id = $1 AND r.cliente_id = $2`,
      [id, req.portal.tercero_id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "Equipo no encontrado" });
    res.json(result.rows[0]);
  } catch (err) {
    next(err);
  }
};

// ---------- Reportes ----------

exports.listarReportes = async (req, res, next) => {
  const { q, caso_id } = req.query;
  const params = [req.portal.tercero_id];
  let sql = `SELECT r.id, r."numeroReporte", r."idCaso", r.created_at,
                    c.numero AS caso_numero, c.titulo AS caso_titulo, c.estado AS caso_estado
             FROM helpdesk.reportes_caso r
             JOIN helpdesk.casos c ON c.id = r."idCaso"
             WHERE c.cliente_id = $1`;
  const casoId = idValido(caso_id);
  if (casoId) { params.push(casoId); sql += ` AND r."idCaso" = $${params.length}`; }
  if (q) {
    params.push(`%${q}%`);
    sql += ` AND (r."numeroReporte"::text ILIKE $${params.length} OR c.numero ILIKE $${params.length} OR c.titulo ILIKE $${params.length})`;
  }
  sql += ` ORDER BY r."numeroReporte" DESC`;
  try {
    const result = await db(req).query(sql, params);
    res.json(result.rows);
  } catch (err) {
    next(err);
  }
};

exports.obtenerReporte = async (req, res, next) => {
  const id = idValido(req.params.id);
  if (!id) return res.status(404).json({ error: "Reporte no encontrado" });
  try {
    const reporte = await consultarReporte(db(req), id, req.portal.tercero_id);
    if (!reporte) return res.status(404).json({ error: "Reporte no encontrado" });
    res.json(reporte);
  } catch (err) {
    next(err);
  }
};
