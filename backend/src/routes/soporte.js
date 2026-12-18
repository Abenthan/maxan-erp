const { Router } = require("express");
const { autenticarPortal, permitirPortal } = require("../middleware/portalSoporte");
const portal = require("../controllers/soporte/portalController");

// API del portal de clientes (/api/soporte). Se monta FUERA del apiRouter del
// ERP: su `authenticate` rechaza las cuentas de cliente (interno = false).
const router = Router();

router.use(autenticarPortal);

router.get("/me", portal.me);

router.get("/casos", permitirPortal("soporte.casos.ver"), portal.listarCasos);
router.post("/casos", permitirPortal("soporte.casos.crear"), portal.crearCaso);
router.get("/casos/:id", permitirPortal("soporte.casos.ver"), portal.obtenerCaso);
router.post("/casos/:id/comentarios", permitirPortal("soporte.casos.comentar"), portal.comentarCaso);

router.get("/recursos", permitirPortal("soporte.recursos.ver"), portal.listarRecursos);
router.get("/recursos/:id", permitirPortal("soporte.recursos.ver"), portal.obtenerRecurso);

router.get("/reportes", permitirPortal("soporte.reportes.ver"), portal.listarReportes);
router.get("/reportes/:id", permitirPortal("soporte.reportes.ver"), portal.obtenerReporte);

module.exports = router;
