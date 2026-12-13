const express = require("express");
const router = express.Router({ mergeParams: true });
const { resolveTenant } = require("../middlewares/tenant.middleware.js");
const PublicStoreController = require("../controllers/publicStore.controller.js");
const ProductController = require("../controllers/product.controller.js");
const { validate } = require("../middlewares/validate.middleware.js");
const { createOrderSchema } = require("../schemas/order.schema.js");
const OrderController = require("../controllers/order.controller.js");
const CouponController = require("../controllers/coupon.controller.js");

const { rateLimit } = require("../utils/http.js");
const ShareController = require("../controllers/share.controller.js");

// Todas las rutas acá adentro pasan primero por resolveTenant
router.use(resolveTenant);

// Frena abuso de checkout (reservas de stock falsas) y fuerza bruta de cupones
const checkoutLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  keyFn: (req) => `checkout:${req.ip}`,
  message: "Demasiados intentos de compra seguidos. Esperá unos minutos.",
});
const couponLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 30,
  keyFn: (req) => `coupon:${req.ip}`,
});

router.get("/bootstrap", PublicStoreController.getBootstrap);
router.get("/products", ProductController.getPublicCatalog);
router.post(
  "/orders",
  checkoutLimiter,
  validate(createOrderSchema),
  OrderController.createPublicOrder,
);
router.post(
  "/payments/mercadopago/preference",
  checkoutLimiter,
  OrderController.createMercadoPagoPreference,
);
router.get("/track/:token", couponLimiter, OrderController.trackPublicOrder);
router.get("/share", ShareController.storePreview);
router.post("/coupons/validate", couponLimiter, CouponController.validatePublicCoupon);
router.post("/shipping/quote", couponLimiter, OrderController.quotePublicShipping);

module.exports = router;
