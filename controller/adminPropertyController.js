const mongoose = require("mongoose");
const Home = require("../Models/home");
const adminAudit = require("../utils/adminAudit");
const cloudinaryStorage = require("../utils/cloudinaryStorage");
const { getHomeImages } = require("../utils/homeImages");
const {
  MAX_IMAGES,
  PROPERTY_CATEGORIES,
  normalizeImageOrder,
  parsePropertyInput,
} = require("../utils/adminPropertyInput");

const getUploadedImages = (req) => {
  const files = req.files || {};
  const selected = files.propertyImages || [];
  if (selected.length) return selected;
  const cover = files.coverImage && files.coverImage[0];
  return [...(cover ? [cover] : []), ...(files.galleryImages || [])];
};

const redirectWithMessage = (req, res, message, path) => {
  req.session.flashMessage = message;
  return res.redirect(path);
};

const cleanupUploadedImages = async (images) => {
  if (!images.length) return;
  try {
    const failures = await cloudinaryStorage.removeUploadedImages(images);
    if (failures) console.error("Could not remove every unreferenced property upload:", failures);
  } catch (error) {
    console.error("Could not clean up unreferenced property uploads:", error.name, error.code || "");
  }
};

const cleanRemovedAssets = async (homeId, assets) => {
  if (!assets.length) return true;
  const urls = assets.map(({ url }) => url);
  const referencedElsewhere = await Home.exists({
    _id: { $ne: homeId },
    $or: [
      { photoUrl: { $in: urls } },
      { photos: { $in: urls } },
      { "cloudinaryAssets.url": { $in: urls } },
    ],
  });
  if (referencedElsewhere) return true;
  return (await cloudinaryStorage.removeUploadedImages(assets)) === 0;
};

exports.getCreateProperty = (req, res) => {
  res.render("admin/property-form", {
    pageTitle: "Add new home",
    currentPage: "admin-property-create",
    editing: false,
    home: null,
    imageUrls: [],
    categories: PROPERTY_CATEGORIES,
  });
};

exports.getEditProperty = async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.homeId)) return res.status(404).send("Property not found.");
  try {
    const home = await Home.findById(req.params.homeId).lean();
    if (!home) return res.status(404).send("Property not found.");
    res.render("admin/property-form", {
      pageTitle: `Edit ${home.houseName}`,
      currentPage: "admin-properties",
      editing: true,
      home: { ...home, listingStatus: home.listingStatus || "PUBLISHED" },
      imageUrls: getHomeImages(home),
      categories: PROPERTY_CATEGORIES,
    });
  } catch (error) {
    next(error);
  }
};

exports.postCreateProperty = async (req, res, next) => {
  const parsed = parsePropertyInput(req.body);
  if (parsed.error) return redirectWithMessage(req, res, parsed.error, "/admin/properties/new");
  const files = getUploadedImages(req);
  if (!files.length || files.length > MAX_IMAGES) {
    return redirectWithMessage(req, res, "Upload at least one property image and no more than nine images.", "/admin/properties/new");
  }

  let uploaded = [];
  try {
    uploaded = await cloudinaryStorage.uploadImages(files);
    const imageUrls = uploaded.map(({ url }) => url);
    const home = await Home.create({
      ...parsed.value,
      ownerId: req.user.id,
      photoUrl: imageUrls[0],
      photos: imageUrls,
      cloudinaryAssets: uploaded,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    try {
      await adminAudit.recordAdminAction(req, "PROPERTY_CREATE", "HOME", home._id, {
        houseName: home.houseName,
        listingStatus: home.listingStatus,
        imageCount: imageUrls.length,
      });
    } catch (error) {
      console.error("Property was created but its admin audit entry failed:", error.name, error.code || "");
      return redirectWithMessage(
        req,
        res,
        "The property was saved, but its audit entry could not be recorded. Notify a Super Admin.",
        `/admin/properties/${home._id}`,
      );
    }
    return redirectWithMessage(req, res, "Property created successfully.", `/admin/properties/${home._id}`);
  } catch (error) {
    if (uploaded.length) await cleanupUploadedImages(uploaded);
    if (error.code === "CLOUDINARY_CONFIGURATION_MISSING") {
      return redirectWithMessage(req, res, "Cloudinary is not configured. No property was saved.", "/admin/properties/new");
    }
    if (error.code === "CLOUDINARY_UPLOAD_FAILED") {
      return redirectWithMessage(req, res, "Cloudinary could not upload the selected images. No property was saved.", "/admin/properties/new");
    }
    return next(error);
  }
};

exports.postEditProperty = async (req, res, next) => {
  const editPath = `/admin/properties/${encodeURIComponent(req.params.homeId)}/edit`;
  if (!mongoose.isValidObjectId(req.params.homeId)) return res.status(404).send("Property not found.");
  const parsed = parsePropertyInput(req.body);
  if (parsed.error) return redirectWithMessage(req, res, parsed.error, editPath);

  let uploaded = [];
  try {
    const home = await Home.findById(req.params.homeId);
    if (!home) return res.status(404).send("Property not found.");
    const oldImages = getHomeImages(home);
    const orderedExistingImages = normalizeImageOrder(
      req.body.imageOrder,
      oldImages,
      req.body.imageOrderSubmitted === "1",
    );
    const removedUrls = oldImages.filter((url) => !orderedExistingImages.includes(url));
    const files = getUploadedImages(req);
    if (files.length > MAX_IMAGES || orderedExistingImages.length + files.length > MAX_IMAGES) {
      return redirectWithMessage(req, res, "A property can display no more than nine images.", editPath);
    }

    uploaded = files.length ? await cloudinaryStorage.uploadImages(files) : [];
    const newUrls = uploaded.map(({ url }) => url);
    const imageUrls = [...orderedExistingImages, ...newUrls];
    if (!imageUrls.length) {
      if (uploaded.length) await cleanupUploadedImages(uploaded);
      return redirectWithMessage(req, res, "Keep or upload at least one property image.", editPath);
    }

    const removedAssets = (home.cloudinaryAssets || [])
      .filter((asset) => asset && removedUrls.includes(asset.url));
    home.set({
      ...parsed.value,
      photoUrl: imageUrls[0],
      photos: imageUrls,
      cloudinaryAssets: [
        ...(home.cloudinaryAssets || []).filter((asset) => asset && !removedUrls.includes(asset.url)),
        ...uploaded,
      ],
      updatedAt: new Date(),
    });
    await home.save();

    let cleanupSucceeded = true;
    try {
      cleanupSucceeded = await cleanRemovedAssets(home._id, removedAssets);
    } catch (error) {
      cleanupSucceeded = false;
      console.error("Property was updated but removed image cleanup failed:", error.name, error.code || "");
    }
    try {
      await adminAudit.recordAdminAction(req, "PROPERTY_UPDATE", "HOME", home._id, {
        houseName: home.houseName,
        listingStatus: home.listingStatus,
        imageCount: imageUrls.length,
        removedImageCount: removedUrls.length,
      });
    } catch (error) {
      console.error("Property was updated but its admin audit entry failed:", error.name, error.code || "");
      return redirectWithMessage(
        req,
        res,
        "The property was saved, but its audit entry could not be recorded. Notify a Super Admin.",
        `/admin/properties/${home._id}`,
      );
    }
    return redirectWithMessage(
      req,
      res,
      cleanupSucceeded
        ? "Property updated successfully."
        : "Property details were saved, but some removed Cloudinary images could not be cleaned up.",
      `/admin/properties/${home._id}`,
    );
  } catch (error) {
    if (uploaded.length) await cleanupUploadedImages(uploaded);
    if (error.code === "CLOUDINARY_CONFIGURATION_MISSING") {
      return redirectWithMessage(req, res, "Cloudinary is not configured. No property changes were saved.", editPath);
    }
    if (error.code === "CLOUDINARY_UPLOAD_FAILED") {
      return redirectWithMessage(req, res, "Cloudinary could not upload the selected images. No property changes were saved.", editPath);
    }
    return next(error);
  }
};
