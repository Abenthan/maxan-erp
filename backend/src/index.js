require('dotenv').config();
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const compression = require("compression");
const { Pool } = require("pg");
const { authenticate } = require("./middleware/auth");
const { seedPermisos } = require("./seed/permisos");

const authRouter = require("./routes/auth");
const usuariosRouter = require("./routes/usuarios");
const rolesRouter = require("./routes/roles");
const permisosRouter = require("./routes/permisos");
const facturasRouter = require("./routes/facturas");
const productosRouter = require("./routes/productos");
const gastosRouter = require("./routes/gastos");
const comprasRouter = require("./routes/compras");
const notasCreditoRouter = require("./routes/notasCredito");
const inventarioRouter = require("./routes/inventario");
const facturacionRouter = require("./routes/facturacion");
const ventasRouter = require("./routes/ventas");
const categoriasRouter = require("./routes/categorias");
const imagenesRouter = require("./routes/imagenes");
const dashboardRouter = require("./routes/dashboard");
const carteraRouter = require("./routes/cartera");
const clasificacionesGastoRouter = require("./routes/clasificacionesGasto");
const tercerosRouter = require("./routes/terceros");
const tiendaRouter = require("./routes/tienda");
const helpdeskRecursosRouter = require("./routes/helpdesk/recursos");
const helpdeskRecursosController = require("./controllers/helpdesk/recursosController");
const helpdeskMantenimientosRouter = require("./routes/helpdesk/mantenimientos");
const helpdeskDetallesRouter = require("./routes/helpdesk/detalles");
const helpdeskCategoriasRouter = require("./routes/helpdesk/categorias");
const helpdeskCasosRouter = require("./routes/helpdesk/casos");
const helpdeskReportesRouter = require("./routes/helpdesk/reportes");
const generalesContactosRouter = require("./routes/generales/contactos");
const helpdeskContactosRouter = require("./routes/helpdesk/contactos");
const helpdeskCategoriasCasoRouter = require("./routes/helpdesk/categoriasCaso");
const helpdeskTiposRecursoRouter = require("./routes/helpdesk/tiposRecurso");
const helpdeskTiposDetalleRouter = require("./routes/helpdesk/tiposDetalle");
const backupRouter = require("./routes/backup");
const soporteRouter = require("./routes/soporte");

const app = express();
app.set('trust proxy', true);
const PORT = process.env.PORT || 3000;

const pool = new Pool({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  max: Number(process.env.DB_POOL_MAX) || 20,
  idleTimeoutMillis: Number(process.env.DB_IDLE_TIMEOUT) || 30000,
  connectionTimeoutMillis: Number(process.env.DB_CONNECTION_TIMEOUT) || 5000,
});

app.locals.pool = pool;

app.use(helmet());
app.use(compression());
app.use(cors({ origin: process.env.CORS_ORIGIN || true }));
app.use(express.text({ type: ["text/xml", "application/xml", "text/plain"] }));
app.use(express.json({ type: "application/json" }));

app.use("/api/auth", authRouter);
app.use("/api/usuarios", usuariosRouter);
app.use("/api/roles", rolesRouter);
app.use("/api/permisos", permisosRouter);
app.use("/api/backup", backupRouter);

app.post("/api/helpdesk/recursos/detectar-pc", helpdeskRecursosController.detectarPC);

// Portal de clientes (soporte.maxansistemas.com): autenticación propia, fuera de
// apiRouter, porque `authenticate` rechaza las cuentas de cliente.
app.use("/api/soporte", soporteRouter);

const apiRouter = express.Router();
apiRouter.use(authenticate);

apiRouter.use("/facturas", facturasRouter);
apiRouter.use("/productos/categorias", categoriasRouter);
apiRouter.use("/productos/:producto_id/imagenes", imagenesRouter);
apiRouter.use("/productos", productosRouter);
apiRouter.use("/gastos/clasificaciones", clasificacionesGastoRouter);
apiRouter.use("/gastos", gastosRouter);
apiRouter.use("/compras", comprasRouter);
apiRouter.use("/notas-credito", notasCreditoRouter);
apiRouter.use("/inventario", inventarioRouter);
apiRouter.use("/facturacion", facturacionRouter);
apiRouter.use("/ventas", ventasRouter);
apiRouter.use("/dashboard", dashboardRouter);
apiRouter.use("/cartera", carteraRouter);
apiRouter.use("/terceros", tercerosRouter);
apiRouter.use("/tienda", tiendaRouter);
apiRouter.use("/helpdesk/recursos", helpdeskRecursosRouter);
apiRouter.use("/helpdesk/mantenimientos", helpdeskMantenimientosRouter);
apiRouter.use("/helpdesk/detalles", helpdeskDetallesRouter);
apiRouter.use("/helpdesk/categorias-mantenimiento", helpdeskCategoriasRouter);
apiRouter.use("/helpdesk/casos", helpdeskCasosRouter);
apiRouter.use("/helpdesk/reportes", helpdeskReportesRouter);
apiRouter.use("/generales/contactos", generalesContactosRouter);
apiRouter.use("/helpdesk/contactos", helpdeskContactosRouter);
apiRouter.use("/helpdesk/categorias-caso", helpdeskCategoriasCasoRouter);
apiRouter.use("/helpdesk/tipos-recurso", helpdeskTiposRecursoRouter);
apiRouter.use("/helpdesk/tipos-detalle", helpdeskTiposDetalleRouter);

app.use("/api", apiRouter);

app.get("/health", async (req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ status: "ok", db: "connected" });
  } catch (error) {
    console.error("Error de conexión a la base de datos:", error.message);
    res.status(500).json({ status: "error", db: "disconnected" });
  }
});

app.use((err, req, res, next) => {
  console.error("Error no manejado:", err);
  const message = process.env.NODE_ENV === "production"
    ? "Error interno del servidor"
    : err.message || "Error interno del servidor";
  res.status(err.status || 500).json({ error: message });
});

let server;

async function start() {
  try {
    await seedPermisos(pool);
    console.log("Permisos y roles inicializados correctamente");
  } catch (error) {
    if (error.code !== "42P01") {
      console.warn("No se pudieron inicializar permisos (puede que la migración SQL no esté aplicada):", error.message);
    }
  }

  server = app.listen(PORT, () => {
    console.log(`Servidor backend escuchando en el puerto ${PORT}`);
  });
}

function gracefulShutdown(signal) {
  console.log(`\n${signal} recibido. Cerrando servidor...`);
  server?.close(() => {
    pool.end().then(() => {
      console.log("Pool de BD cerrado. Servidor detenido.");
      process.exit(0);
    });
  });
  setTimeout(() => {
    console.error("Forzando cierre después de timeout");
    process.exit(1);
  }, 10000);
}

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT", () => gracefulShutdown("SIGINT"));

start();
