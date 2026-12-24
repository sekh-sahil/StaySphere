const test = require("node:test");
const assert = require("node:assert/strict");
const { Writable } = require("node:stream");
const cloudinary = require("cloudinary").v2;
const { uploadImages } = require("../utils/cloudinaryStorage");
const listingImageUpload = require("../utils/listingImageUpload");

const cloudinaryEnvKeys = [
  "CLOUDINARY_CLOUD_NAME",
  "CLOUDINARY_API_KEY",
  "CLOUDINARY_API_SECRET",
];

const restoreEnv = (values) => {
  for (const [key, value] of Object.entries(values)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
};

test("upload middleware accepts matching PNG signatures and rejects mismatched bytes", () => {
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.equal(listingImageUpload.hasValidImageSignature({ buffer: png, mimetype: "image/png" }), true);
  assert.equal(listingImageUpload.hasValidImageSignature({ buffer: Buffer.from("not an image"), mimetype: "image/png" }), false);
});

test("image upload fails explicitly when Cloudinary credentials are absent", async (t) => {
  const originalValues = Object.fromEntries(cloudinaryEnvKeys.map(key => [key, process.env[key]]));
  t.after(() => restoreEnv(originalValues));
  for (const key of cloudinaryEnvKeys) delete process.env[key];
  await assert.rejects(
    uploadImages([{ buffer: Buffer.from("image") }]),
    error => error.code === "CLOUDINARY_CONFIGURATION_MISSING",
  );
});

test("image upload streams bytes and returns the Cloudinary URL and public ID", async (t) => {
  const originalValues = Object.fromEntries(cloudinaryEnvKeys.map(key => [key, process.env[key]]));
  const originalUploadStream = cloudinary.uploader.upload_stream;
  t.after(() => {
    restoreEnv(originalValues);
    cloudinary.uploader.upload_stream = originalUploadStream;
  });
  process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
  process.env.CLOUDINARY_API_KEY = "test-key";
  process.env.CLOUDINARY_API_SECRET = "test-secret";

  cloudinary.uploader.upload_stream = (options, callback) => {
    assert.equal(options.folder, "staysphere/properties");
    const stream = new Writable({
      write(_chunk, _encoding, done) { done(); },
    });
    stream.on("finish", () => callback(null, {
      secure_url: "https://res.cloudinary.com/test-cloud/image/upload/test.jpg",
      public_id: "staysphere/properties/test",
    }));
    return stream;
  };

  const [image] = await uploadImages([{ buffer: Buffer.from("image") }]);
  assert.equal(image.url, "https://res.cloudinary.com/test-cloud/image/upload/test.jpg");
  assert.equal(image.publicId, "staysphere/properties/test");
});

test("partial Cloudinary uploads are removed when a later image upload fails", async (t) => {
  const originalValues = Object.fromEntries(cloudinaryEnvKeys.map(key => [key, process.env[key]]));
  const originalUploadStream = cloudinary.uploader.upload_stream;
  const originalDestroy = cloudinary.uploader.destroy;
  t.after(() => {
    restoreEnv(originalValues);
    cloudinary.uploader.upload_stream = originalUploadStream;
    cloudinary.uploader.destroy = originalDestroy;
  });
  process.env.CLOUDINARY_CLOUD_NAME = "test-cloud";
  process.env.CLOUDINARY_API_KEY = "test-key";
  process.env.CLOUDINARY_API_SECRET = "test-secret";
  const deletedIds = [];
  let uploadNumber = 0;
  cloudinary.uploader.upload_stream = (_options, callback) => {
    uploadNumber += 1;
    const stream = new Writable({
      write(_chunk, _encoding, done) { done(); },
    });
    stream.on("finish", () => {
      if (uploadNumber === 1) {
        callback(null, { secure_url: "https://cdn.example/one.jpg", public_id: "one" });
      } else {
        callback(new Error("simulated upload failure"));
      }
    });
    return stream;
  };
  cloudinary.uploader.destroy = async (publicId) => {
    deletedIds.push(publicId);
    return { result: "ok" };
  };

  await assert.rejects(
    uploadImages([{ buffer: Buffer.from("one") }, { buffer: Buffer.from("two") }]),
    error => error.code === "CLOUDINARY_UPLOAD_FAILED",
  );
  assert.deepEqual(deletedIds, ["one"]);
});
