const express = require("express");
const router = express.Router();
const { validate } = require("../middlewares/validate.middleware.js");
const { loginSchema } = require("../schemas/auth.schema.js");
const AuthController = require("../controllers/auth.controller.js");

const { rateLimit } = require("../utils/http.js");
const { verifyToken } = require("../middlewares/auth.middleware.js");

// 10 intentos cada 15 minutos por IP + email
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyFn: (req) =>
    `login:${req.ip}:${String(req.body?.email || "").toLowerCase().trim()}`,
  message: "Demasiados intentos de ingreso. Probá de nuevo en 15 minutos.",
});

router.post("/login", loginLimiter, validate(loginSchema), AuthController.login);
router.patch("/password", loginLimiter, verifyToken, AuthController.changePassword);

module.exports = router;
