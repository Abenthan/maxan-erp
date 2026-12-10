const express = require("express");
const router = express.Router();
const ctrl = require("../controllers/facturacionController");

router.get("/utilidad/productos", ctrl.utilidadProductos);
router.get("/utilidad/facturas", ctrl.utilidadFacturas);
router.get("/utilidad/items", ctrl.utilidadItems);
router.get("/utilidad/items/:id", ctrl.utilidadItem);
router.get("/utilidad/resumen", ctrl.utilidadResumen);
router.get("/:factura_id/utilidad", ctrl.utilidad);

module.exports = router;
