const express = require("express");
const { authorize } = require("../middleware/auth");
const router = express.Router();
const ctrl = require("../controllers/carteraController");

const ver = authorize("cartera.ver");
const gestionar = authorize("cartera.gestionar");

router.get("/ingresos", ver, ctrl.listIngresos);
router.get("/pagos", ctrl.listPagos);
router.get("/pagos/:id", ctrl.getPago);
router.post("/pagos", ctrl.createPago);
router.put("/pagos/:id", ctrl.updatePago);
router.post("/pagos/:id/anular", ctrl.anularPago);

router.get("/activa", ctrl.listCarteraActiva);

router.get("/clientes-deuda", ctrl.listClientesConDeuda);
router.get("/clientes-deuda/:cliente_id/facturas", ctrl.getFacturasPendientesCliente);

router.get("/medios-pago", ctrl.listMediosPago);
router.post("/medios-pago", ctrl.createMedioPago);

router.get("/retenciones", ctrl.listRetenciones);

// Anticipos de clientes (saldos a favor)
router.get("/anticipos", ver, ctrl.listAnticipos);
router.get("/anticipos/:id", ver, ctrl.getAnticipo);
router.post("/anticipos", gestionar, ctrl.createAnticipo);
router.post("/anticipos/:id/aplicar", gestionar, ctrl.aplicarAnticipo);
router.delete("/anticipos/:id/aplicaciones/:aplicacion_id", gestionar, ctrl.desaplicarAnticipo);
router.post("/anticipos/:id/anular", gestionar, ctrl.anularAnticipo);

module.exports = router;
