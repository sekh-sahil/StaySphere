const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const Home = require("../Models/home");
const adminAudit = require("../utils/adminAudit");
const cloudinaryStorage = require("../utils/cloudinaryStorage");
const controller = require("../controller/adminPropertyController");

const requestBody = {
  houseName: "Sea View Apartment",
  location: "Goa",
  address: "A verified address in Goa",
  description: "A real property description with facilities and nearby attractions.",
  category: "Apartment",
  price: "3500",
  maxGuests: "4",
  bedrooms: "2",
  bathrooms: "2",
  amenities: "Wi-Fi, Kitchen",
  listingStatus: "PUBLISHED",
};

const makeResponse = () => ({
  statusCode: 200,
  redirectPath: null,
  status(statusCode) { this.statusCode = statusCode; return this; },
  redirect(path) { this.redirectPath = path; return this; },
});

test("admin property creation uses ordered Cloudinary uploads and allowlisted fields", async () => {
  const originals = {
    create: Home.create,
    uploadImages: cloudinaryStorage.uploadImages,
    recordAdminAction: adminAudit.recordAdminAction,
  };
  const created = [];
  let auditAction;
  const homeId = new mongoose.Types.ObjectId();
  Home.create = async (document) => {
    created.push(document);
    return { ...document, _id: homeId };
  };
  cloudinaryStorage.uploadImages = async (files) => files.map((file, index) => ({
    url: `https://images.example.test/property-${index + 1}.jpg`,
    publicId: `test/property-${index + 1}`,
  }));
  adminAudit.recordAdminAction = async (_req, action) => { auditAction = action; };

  const req = {
    body: requestBody,
    files: { propertyImages: [{ originalname: "cover.jpg" }, { originalname: "gallery.jpg" }] },
    user: { id: new mongoose.Types.ObjectId().toString(), role: "ADMIN" },
    session: {},
  };
  const res = makeResponse();
  let nextError;
  try {
    await controller.postCreateProperty(req, res, (error) => { nextError = error; });
  } finally {
    Home.create = originals.create;
    cloudinaryStorage.uploadImages = originals.uploadImages;
    adminAudit.recordAdminAction = originals.recordAdminAction;
  }

  assert.equal(nextError, undefined);
  assert.equal(created.length, 1);
  assert.equal(created[0].ownerId, req.user.id);
  assert.equal(created[0].listingStatus, "PUBLISHED");
  assert.equal(created[0].photoUrl, "https://images.example.test/property-1.jpg");
  assert.deepEqual(created[0].photos, [
    "https://images.example.test/property-1.jpg",
    "https://images.example.test/property-2.jpg",
  ]);
  assert.equal(created[0].rating, undefined);
  assert.equal(auditAction, "PROPERTY_CREATE");
  assert.equal(res.redirectPath, `/admin/properties/${homeId}`);
});

test("failed property save attempts to clean newly uploaded Cloudinary assets", async () => {
  const originals = {
    create: Home.create,
    uploadImages: cloudinaryStorage.uploadImages,
    removeUploadedImages: cloudinaryStorage.removeUploadedImages,
  };
  const removed = [];
  const assets = [{ url: "https://images.example.test/new.jpg", publicId: "test/new" }];
  Home.create = async () => { throw new Error("isolated database failure"); };
  cloudinaryStorage.uploadImages = async () => assets;
  cloudinaryStorage.removeUploadedImages = async (images) => {
    removed.push(...images);
    return 0;
  };

  const req = {
    body: requestBody,
    files: { propertyImages: [{ originalname: "cover.jpg" }] },
    user: { id: new mongoose.Types.ObjectId().toString(), role: "SUPER_ADMIN" },
    session: {},
  };
  const res = makeResponse();
  let nextError;
  try {
    await controller.postCreateProperty(req, res, (error) => { nextError = error; });
  } finally {
    Home.create = originals.create;
    cloudinaryStorage.uploadImages = originals.uploadImages;
    cloudinaryStorage.removeUploadedImages = originals.removeUploadedImages;
  }

  assert.deepEqual(removed, assets);
  assert.equal(nextError.message, "isolated database failure");
});

test("property edit preserves ordered remaining images and deletes only unreferenced removed Cloudinary assets", async () => {
  const originals = {
    findById: Home.findById,
    exists: Home.exists,
    removeUploadedImages: cloudinaryStorage.removeUploadedImages,
    recordAdminAction: adminAudit.recordAdminAction,
  };
  const homeId = new mongoose.Types.ObjectId();
  const cover = { url: "https://images.example.test/cover.jpg", publicId: "test/cover" };
  const gallery = { url: "https://images.example.test/gallery.jpg", publicId: "test/gallery" };
  const home = {
    _id: homeId,
    photoUrl: cover.url,
    photos: [cover.url, gallery.url],
    cloudinaryAssets: [cover, gallery],
    set(values) { Object.assign(this, values); },
    async save() {},
  };
  let removed = [];
  Home.findById = async () => home;
  Home.exists = async () => null;
  cloudinaryStorage.removeUploadedImages = async (assets) => {
    removed = assets;
    return 0;
  };
  adminAudit.recordAdminAction = async () => {};

  const req = {
    params: { homeId: homeId.toString() },
    body: { ...requestBody, imageOrderSubmitted: "1", imageOrder: cover.url },
    files: {},
    user: { id: new mongoose.Types.ObjectId().toString(), role: "ADMIN" },
    session: {},
  };
  const res = makeResponse();
  let nextError;
  try {
    await controller.postEditProperty(req, res, (error) => { nextError = error; });
  } finally {
    Home.findById = originals.findById;
    Home.exists = originals.exists;
    cloudinaryStorage.removeUploadedImages = originals.removeUploadedImages;
    adminAudit.recordAdminAction = originals.recordAdminAction;
  }

  assert.equal(nextError, undefined);
  assert.deepEqual(home.photos, [cover.url]);
  assert.deepEqual(home.cloudinaryAssets, [cover]);
  assert.deepEqual(removed, [gallery]);
  assert.equal(res.redirectPath, `/admin/properties/${homeId}`);
});
