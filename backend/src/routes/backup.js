const { Router } = require("express");
const { authenticate, authorize } = require("../middleware/auth");
const { spawn } = require("child_process");
const { Transform } = require("stream");

const router = Router();

router.use(authenticate, authorize("usuarios.gestionar"));

// Cómo se ejecuta pg_dump:
//   - "directo" (por defecto en Docker): el cliente pg_dump instalado en la imagen del
//     backend (postgresql16-client) se conecta a DB_HOST:DB_PORT con las credenciales del .env.
//   - "docker": `docker exec <contenedor> pg_dump` — solo sirve si el backend corre en el
//     host (fuera de Docker) y el host tiene Docker. Contenedor: DB_DOCKER_CONTAINER.
//   DB_USE_DOCKER=true fuerza docker, DB_USE_DOCKER=false fuerza directo; sin definir prueba
//   directo y, si no hay pg_dump, docker.
const MODO_CONFIG = process.env.DB_USE_DOCKER === "true" ? "docker" : process.env.DB_USE_DOCKER === "false" ? "directo" : "auto";
const DB_CONTAINER = process.env.DB_DOCKER_CONTAINER || "maxan_db_dev";
const FIN_BACKUP = "-- FIN DEL BACKUP MAXAN (completo)";

function dbConfig() {
  return {
    host: process.env.DB_HOST || "localhost",
    port: String(process.env.DB_PORT || "5432"),
    user: process.env.DB_USER || "maxan_user",
    password: process.env.DB_PASSWORD || "",
    name: process.env.DB_NAME || "maxan_erp",
  };
}

function pgDumpArgs() {
  const db = dbConfig();
  return ["-U", db.user, "--column-inserts", "--no-owner", "--no-acl", db.name];
}

function comando(modo, args) {
  const db = dbConfig();
  if (modo === "docker") {
    return { cmd: "docker", args: ["exec", "-i", DB_CONTAINER, "pg_dump", ...args], env: process.env };
  }
  return { cmd: "pg_dump", args: ["-h", db.host, "-p", db.port, ...args], env: { ...process.env, PGPASSWORD: db.password } };
}

function ejecutar(cmd, args, env) {
  return new Promise((resolve) => {
    let stdout = "";
    let stderr = "";
    let proc;
    try {
      proc = spawn(cmd, args, { env, stdio: ["ignore", "pipe", "pipe"] });
    } catch (err) {
      return resolve({ code: -1, stdout, stderr: err.message });
    }
    proc.stdout.on("data", (c) => { stdout += c.toString(); });
    proc.stderr.on("data", (c) => { stderr += c.toString(); });
    proc.on("error", (err) => resolve({ code: -1, stdout, stderr: err.message }));
    proc.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

function versionMayor(texto) {
  const m = /(\d+)(?:\.\d+)?/.exec(texto || "");
  return m ? Number(m[1]) : null;
}

/** Detecta el modo que funciona y valida que pg_dump sea compatible con el servidor. */
async function detectar(pool) {
  const modos = MODO_CONFIG === "auto" ? ["directo", "docker"] : [MODO_CONFIG];
  const { rows } = await pool.query("SELECT current_setting('server_version_num')::int AS num, current_setting('server_version') AS txt");
  const servidorMayor = Math.floor(rows[0].num / 10000);
  const servidor = rows[0].txt;

  let ultimoError = "";
  for (const modo of modos) {
    const { cmd, args, env } = comando(modo, ["--version"]);
    // `docker exec ... pg_dump -h ...` no aplica: para --version solo importa el binario
    const r = await ejecutar(cmd, modo === "docker" ? args : ["--version"], env);
    if (r.code !== 0) {
      ultimoError = modo === "docker"
        ? `No se pudo ejecutar docker exec en el contenedor '${DB_CONTAINER}'.`
        : "pg_dump no está instalado en el servidor del backend.";
      continue;
    }
    const version = r.stdout.trim();
    const mayor = versionMayor(version.replace(/^pg_dump \(PostgreSQL\)\s*/, ""));
    if (mayor !== null && mayor < servidorMayor) {
      return {
        disponible: false, modo, version, servidor,
        detalle: `La versión de pg_dump (${mayor}) es anterior a la del servidor PostgreSQL (${servidorMayor}). Instale postgresql${servidorMayor}-client en la imagen del backend.`,
      };
    }
    return { disponible: true, modo, version, servidor };
  }
  return {
    disponible: false, modo: MODO_CONFIG, version: null, servidor,
    detalle: `${ultimoError} Reconstruya la imagen del backend (incluye postgresql16-client) o configure DB_USE_DOCKER en el .env.`,
  };
}

/** Esquemas de usuario de la BD (todos menos los del sistema y public, que pg_dump no recrea). */
async function esquemasDeUsuario(pool) {
  const { rows } = await pool.query(
    `SELECT nspname FROM pg_namespace
      WHERE nspname !~ '^pg_' AND nspname NOT IN ('information_schema', 'public')
      ORDER BY nspname`
  );
  return rows.map((r) => r.nspname);
}

router.get("/verificar", async (req, res) => {
  try {
    res.json(await detectar(req.app.locals.pool));
  } catch (err) {
    console.error("Error al verificar pg_dump:", err.message);
    res.json({ disponible: false, version: null, detalle: "No se pudo consultar la base de datos." });
  }
});

router.get("/descargar", async (req, res) => {
  const pool = req.app.locals.pool;
  let estado;
  let esquemas;
  try {
    estado = await detectar(pool);
    esquemas = await esquemasDeUsuario(pool);
  } catch (err) {
    console.error("Error al preparar backup:", err.message);
    return res.status(500).json({ error: "No se pudo consultar la base de datos." });
  }
  if (!estado.disponible) return res.status(500).json({ error: "No se puede generar el backup. " + estado.detalle });

  const { cmd, args, env } = comando(estado.modo, pgDumpArgs());
  const proc = spawn(cmd, args, { env, stdio: ["ignore", "pipe", "pipe"] });

  // Si el usuario cancela la descarga, detener pg_dump
  res.on("close", () => { if (!res.writableFinished) proc.kill(); });

  // pg_dump 16.10+ agrega meta-comandos \restrict / \unrestrict (no son SQL; rompen DBeaver)
  let buf = "";
  const esMeta = (l) => l.startsWith("\\restrict") || l.startsWith("\\unrestrict");
  const filtro = new Transform({
    transform(chunk, _enc, cb) {
      buf += chunk.toString();
      const lines = buf.split("\n");
      buf = lines.pop() || "";
      for (const line of lines) if (!esMeta(line)) this.push(line + "\n");
      cb();
    },
    flush(cb) {
      if (buf && !esMeta(buf)) this.push(buf + "\n");
      cb();
    },
  });
  const filtroTermino = new Promise((resolve) => filtro.on("end", resolve));

  let stderr = "";
  let iniciado = false;
  proc.stderr.on("data", (c) => { stderr += c.toString(); });

  // Los encabezados se envían con el primer dato de pg_dump: si falla antes, se responde JSON con el error
  proc.stdout.once("data", (primero) => {
    iniciado = true;
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const db = dbConfig();
    res.setHeader("Content-Type", "application/sql; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="maxan_backup_${timestamp}.sql"`);
    res.write(
      `-- Backup completo de la base de datos ${db.name} (Maxan ERP)\n` +
      `-- Generado: ${new Date().toISOString()} · servidor PostgreSQL ${estado.servidor} · ${estado.version}\n` +
      `-- Restaurar: ejecutar este script completo en una BD PostgreSQL ${versionMayor(estado.servidor)} (DBeaver o psql).\n` +
      `-- Borra y recrea los esquemas: ${esquemas.join(", ")}.\n\n` +
      esquemas.map((s) => `DROP SCHEMA IF EXISTS "${s}" CASCADE;`).join("\n") + "\n\n"
    );
    filtro.pipe(res, { end: false });
    filtro.write(primero);
    proc.stdout.pipe(filtro);
  });

  proc.on("error", (err) => {
    console.error("Error al ejecutar pg_dump:", err.message);
  });

  proc.on("close", async (code) => {
    if (code === 0 && iniciado) {
      await filtroTermino;
      res.end(`\n${FIN_BACKUP}\n`);
      return;
    }
    console.error("pg_dump falló. Código:", code, "stderr:", stderr.trim());
    if (!iniciado) {
      if (!res.headersSent) {
        res.status(500).json({ error: `pg_dump terminó con error: ${stderr.trim().split("\n").pop() || "código " + code}` });
      }
    } else {
      // Ya se enviaron datos: cortar la conexión para que la descarga falle y no quede un archivo incompleto
      res.destroy(new Error("pg_dump falló a mitad del backup"));
    }
  });
});

module.exports = router;
