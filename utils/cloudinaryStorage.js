const { Readable } = require("node:stream");
const { v2: cloudinary } = require("cloudinary");

class ImageStorageConfigurationError extends Error {
  constructor() {
    super("Cloudinary image storage is not configured.");
    this.code = "CLOUDINARY_CONFIGURATION_MISSING";
  }
}

const isCloudinaryConfigured = () => Boolean(
  process.env.CLOUDINARY_CLOUD_NAME
  && process.env.CLOUDINARY_API_KEY
  && process.env.CLOUDINARY_API_SECRET,
);

const getCloudinaryClient = () => {
  if (!isCloudinaryConfigured()) throw new ImageStorageConfigurationError();
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  return cloudinary;
};

const uploadImage = (client, file) => new Promise((resolve, reject) => {
  const stream = client.uploader.upload_stream({
    folder: "staysphere/properties",
    resource_type: "image",
  }, (error, result) => {
    if (error) return reject(error);
    if (!result || !result.secure_url || !result.public_id) {
      return reject(new Error("Cloudinary returned an incomplete image upload result."));
    }
    return resolve({ url: result.secure_url, publicId: result.public_id });
  });
  Readable.from([file.buffer]).pipe(stream);
});

const removeUploadedImages = async (images) => {
  if (!images.length) return 0;
  const client = getCloudinaryClient();
  const results = await Promise.allSettled(
    images.map(({ publicId }) => client.uploader.destroy(publicId, { resource_type: "image" })),
  );
  const failures = results.filter(result => result.status === "rejected");
  if (failures.length) {
    console.error("Cloudinary could not remove all rolled-back uploads:", failures.length);
  }
  return failures.length;
};

const uploadImages = async (files) => {
  const client = getCloudinaryClient();
  const uploaded = [];
  try {
    for (const file of files) uploaded.push(await uploadImage(client, file));
    return uploaded;
  } catch (error) {
    await removeUploadedImages(uploaded);
    const uploadError = new Error("Cloudinary image upload failed.");
    uploadError.code = "CLOUDINARY_UPLOAD_FAILED";
    uploadError.cause = error;
    throw uploadError;
  }
};

module.exports = {
  ImageStorageConfigurationError,
  isCloudinaryConfigured,
  removeUploadedImages,
  uploadImages,
};
