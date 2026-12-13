const cloudinary = require("cloudinary").v2;
const multer = require("multer");
require("dotenv").config();

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
  secure: true,
});

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB por foto
const ALLOWED_FORMATS = ["jpg", "jpeg", "png", "webp"];

// Firma real del archivo (los primeros bytes), no lo que declara el navegador.
const looksLikeImage = (buf) =>
  buf.length > 12 &&
  ((buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) || // JPEG
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) || // PNG
    (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP")); // WEBP

const imageFilter = (req, file, cb) => {
  if (!/^image\/(jpeg|png|webp)$/.test(file.mimetype)) {
    return cb(Object.assign(new Error("Formato no permitido"), { code: "BAD_FORMAT" }));
  }
  return cb(null, true);
};

const uploadBuffer = (buffer, folder) =>
  new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        resource_type: "image",
        allowed_formats: ALLOWED_FORMATS,
        transformation: [{ width: 1200, crop: "limit", quality: "auto" }],
      },
      (error, result) => (error ? reject(error) : resolve(result)),
    );
    stream.end(buffer);
  });

/**
 * Sube a Cloudinary los archivos que multer dejó en memoria y completa
 * file.path (URL https) y file.filename (public_id), igual que hacía
 * multer-storage-cloudinary, para no cambiar los controladores.
 */
const sendToCloudinary = async (req, res, next) => {
  const files = req.files || (req.file ? [req.file] : []);
  if (files.length === 0) return next();
  try {
    const folder = `saas-retail/${req.storeId ? `store_${req.storeId}` : "general"}`;
    for (const file of files) {
      if (!looksLikeImage(file.buffer)) {
        const err = new Error("El archivo no es una imagen válida (jpg, png o webp)");
        err.statusCode = 400;
        throw err;
      }
      const result = await uploadBuffer(file.buffer, folder);
      file.path = result.secure_url;
      file.filename = result.public_id;
      file.buffer = undefined;
    }
    return next();
  } catch (error) {
    return next(error);
  }
};

const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 5 },
  fileFilter: imageFilter,
});

// Misma interfaz que antes: upload.single(campo) y upload.array(campo, n)
const upload = {
  single: (field) => [memoryUpload.single(field), sendToCloudinary],
  array: (field, max) => [memoryUpload.array(field, max), sendToCloudinary],
};

module.exports = { cloudinary, upload, looksLikeImage };
