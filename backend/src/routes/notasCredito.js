const express = require("express");
const multer = require("multer");
const { authorize } = require("../middleware/auth");
const router = express.Router();
const ctrl = require("../controllers/notasCreditoController");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

const ver = authorize("notas_credito.ver");
const gestionar = authorize("notas_credito.gestionar");

// Notas crédito de compra
router.post("/compra/parsear-xml", gestionar, upload.single("archivo"), ctrl.parsearCompra);
router.post("/compra", gestionar, upload.single("archivo"), ctrl.crearCompra);
router.get("/compra", ver, ctrl.listarCompra);
router.get("/compra/:id", ver, ctrl.obtenerCompra);
router.post("/compra/:id/vincular", gestionar, ctrl.vincularCompra);
router.post("/compra/:id/anular", gestionar, ctrl.anularCompra);

// Notas crédito de venta
router.post("/venta/parsear-xml", gestionar, upload.single("archivo"), ctrl.parsearVenta);
router.post("/venta", gestionar, upload.single("archivo"), ctrl.crearVenta);
router.get("/venta", ver, ctrl.listarVenta);
router.get("/venta/:id", ver, ctrl.obtenerVenta);
router.post("/venta/:id/vincular", gestionar, ctrl.vincularVenta);
router.post("/venta/:id/anular", gestionar, ctrl.anularVenta);

module.exports = router;
