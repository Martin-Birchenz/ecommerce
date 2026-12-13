const express = require("express");
const router = express.Router();
const {
  verifyToken,
  requireRole,
} = require("../middlewares/auth.middleware.js");
const { validate } = require("../middlewares/validate.middleware.js");
const { createProductSchema } = require("../schemas/product.schema.js");
const { upload } = require("../config/cloudinary.js");
const TeamController = require("../controllers/team.controller.js");
const AiController = require("../controllers/ai.controller.js");
const ReportsController = require("../controllers/reports.controller.js");
const ProductController = require("../controllers/product.controller.js");
const { updateOrderStatusSchema } = require("../schemas/order.schema.js");
const OrderController = require("../controllers/order.controller.js");
const AdminStoreController = require("../controllers/adminStore.controller.js");
const CouponController = require("../controllers/coupon.controller.js");

router.use(verifyToken, requireRole("store_admin", "staff"));

// Productos y Variantes
router.get("/products", ProductController.getAdminProducts);
router.post(
  "/products",
  validate(createProductSchema),
  ProductController.createProduct,
);
router.post("/products/bulk-price", ProductController.bulkUpdatePrices);
router.get("/products/export", ProductController.exportCatalog);
router.post("/products/import", ProductController.importCatalog);
router.post("/products/:id/duplicate", ProductController.duplicateProduct);
router.post(
  "/products/upload",
  upload.array("images", 5),
  ProductController.uploadImages,
);
router.patch("/variants/:variantId/stock", ProductController.updateStock);
router.patch("/products/:id/toggle", ProductController.toggleFlag);

router.get("/orders", OrderController.getAdminOrders);
router.post("/counter-sales", OrderController.createCounterSale);
router.patch(
  "/orders/:id/status",
  validate(updateOrderStatusSchema),
  OrderController.updateOrderStatus,
);

// Configuración (incluye credenciales de cobro y envío): solo el dueño del comercio
router.get(
  "/settings",
  requireRole("store_admin"),
  AdminStoreController.getSettings,
);
router.put(
  "/settings",
  requireRole("store_admin"),
  AdminStoreController.updateSettings,
);

// Subida de una imagen suelta (logo, banner) desde el editor de diseño
router.post("/upload", upload.single("image"), (req, res) => {
  if (!req.file) {
    return res
      .status(400)
      .json({ success: false, message: "No se recibió ninguna imagen" });
  }
  return res.status(200).json({
    success: true,
    data: { url: req.file.path, public_id: req.file.filename },
  });
});
router.get("/reports", requireRole("store_admin"), ReportsController.summary);
router.get("/reports/orders.csv", requireRole("store_admin"), ReportsController.exportOrders);
// IA (si ANTHROPIC_API_KEY está configurada)
const { describeLimit, catalogLimit, imageUpload, requireAi } = AiController.middlewares;
router.get("/ai/status", AiController.status);
router.post("/ai/describe", requireAi, describeLimit, AiController.describe);
router.post("/ai/catalog-from-image", requireAi, catalogLimit, imageUpload.single("image"), AiController.catalogFromImage);

router.get("/team", requireRole("store_admin"), TeamController.list);
router.post("/team", requireRole("store_admin"), TeamController.create);
router.patch("/team/:id", requireRole("store_admin"), TeamController.update);
router.get("/categories", AdminStoreController.getCategories);
router.post("/categories", AdminStoreController.createCategory);
router.put(
  "/products/:id",
  validate(createProductSchema),
  ProductController.updateProduct,
);
router.get("/subcategories", AdminStoreController.getSubcategories);
router.post("/subcategories", AdminStoreController.createSubcategory);
router.get("/dashboard", AdminStoreController.getDashboardStats);
router.get("/coupons", CouponController.listAdminCoupons);
router.post("/coupons", CouponController.createCoupon);
router.patch("/coupons/:id/toggle", CouponController.toggleCoupon);
router.put("/categories/:id", AdminStoreController.updateCategory);
router.delete("/categories/:id", AdminStoreController.deleteCategory);
router.delete("/subcategories/:id", AdminStoreController.deleteSubcategory);
router.post(
  "/orders/:id/shipping-label",
  OrderController.generateShippingLabel,
);
router.patch("/orders/:id/tracking", OrderController.setTracking);
router.get(
  "/orders/:id/shipping-label/print",
  OrderController.printShippingLabel,
);

module.exports = router;
