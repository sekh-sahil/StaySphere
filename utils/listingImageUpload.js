const multer = require("multer");

const acceptedMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 9,
    fields: 40,
    fieldSize: 10 * 1024,
    parts: 60,
  },
  fileFilter(req, file, callback) {
    if (!acceptedMimeTypes.has(file.mimetype)) {
      const error = new Error("Only JPEG, PNG, and WebP images are accepted.");
      error.code = "INVALID_IMAGE_TYPE";
      return callback(error);
    }
    return callback(null, true);
  },
});

const hasValidImageSignature = (file) => {
  const { buffer, mimetype } = file;
  if (mimetype === "image/jpeg") {
    return buffer.length >= 3
      && buffer[0] === 0xff
      && buffer[1] === 0xd8
      && buffer[2] === 0xff;
  }
  if (mimetype === "image/png") {
    return buffer.length >= 8
      && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  }
  return mimetype === "image/webp"
    && buffer.length >= 12
    && buffer.toString("ascii", 0, 4) === "RIFF"
    && buffer.toString("ascii", 8, 12) === "WEBP";
};

const uploadMessage = (error) => {
  if (error.code === "INVALID_IMAGE_TYPE") return "Upload a valid JPEG, PNG, or WebP image.";
  if (error.code === "LIMIT_FILE_SIZE") return "Each uploaded image must be 5 MB or smaller.";
  if (error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE") {
    return "Upload one cover image and no more than eight gallery images.";
  }
  return "The image upload could not be processed. Check the files and try again.";
};

const listingImageUpload = (redirectPath) => (req, res, next) => {
  upload.fields([
    { name: "coverImage", maxCount: 1 },
    { name: "galleryImages", maxCount: 8 },
    { name: "propertyImages", maxCount: 9 },
  ])(req, res, (error) => {
    if (error) {
      if (error instanceof multer.MulterError || error.code === "INVALID_IMAGE_TYPE") {
        req.listingImageUploadError = { message: uploadMessage(error), redirectPath };
        return next();
      }
      return next(error);
    }

    const files = Object.values(req.files || {}).flat();
    if (files.some(file => !hasValidImageSignature(file))) {
      req.listingImageUploadError = {
        message: "The selected file contents do not match a supported image format.",
        redirectPath,
      };
    }
    return next();
  });
};

module.exports = listingImageUpload;
module.exports.hasValidImageSignature = hasValidImageSignature;
