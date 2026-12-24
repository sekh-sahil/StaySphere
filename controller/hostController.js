const Home = require("../Models/home");
const Booking = require("../Models/booking");
const BookingNight = require("../Models/bookingNight");
const Favourite = require("../Models/favourites");
const mongoose = require("mongoose");
const {
  removeUploadedImages,
  uploadImages,
} = require("../utils/cloudinaryStorage");
const { withHomeCoverImage } = require("../utils/homeImages");
const categories = ["Apartment", "House", "Cabin", "Villa", "Unique stay", "Home"];

const parseListing = (input, { hasUploadedCover = false, galleryImageCount = 0 } = {}) => {
  const body = input || {};
  const houseName = String(body.houseName || "").trim();
  const location = String(body.location || "").trim();
  const description = String(body.description || "").trim();
  const photoUrl = String(body.photoUrl || "").trim();
  const price = Number(body.price);
  const rating = body.rating === "" || body.rating === undefined ? 0 : Number(body.rating);
  const maxGuests = Number(body.maxGuests);
  const category = String(body.category || "Home").trim();
  const amenities = String(body.amenities || "").split(",").map(value => value.trim()).filter(Boolean);
  const photos = String(body.photoUrls || "").split(/\r?\n/).map(value => value.trim()).filter(Boolean);
  const isWebUrl = (value) => {
    try {
      return ["http:", "https:"].includes(new URL(value).protocol);
    } catch {
      return false;
    }
  };
  if (!houseName || houseName.length > 120 || !location || location.length > 160 ||
      !description || description.length > 5000 || !Number.isFinite(price) || price <= 0 ||
      !Number.isFinite(rating) || rating < 0 || rating > 5 ||
      !Number.isInteger(maxGuests) || maxGuests < 1 || maxGuests > 50 ||
      !categories.includes(category) || (!isWebUrl(photoUrl) && !hasUploadedCover) ||
      photos.length + galleryImageCount + 1 > 20 || photos.some(value => !isWebUrl(value)) ||
      amenities.length > 30 || amenities.some(value => value.length > 60)) {
    return null;
  }
  return {
    houseName,
    location,
    description,
    price,
    rating,
    photoUrl,
    category,
    maxGuests,
    amenities,
    photos: [...new Set([photoUrl, ...photos].filter(Boolean))],
  };
};

const getListingFiles = (req) => {
  const files = req.files || {};
  const cover = files.coverImage && files.coverImage[0];
  const gallery = files.galleryImages || [];
  return { cover, gallery, all: [...(cover ? [cover] : []), ...gallery] };
};

const prepareListingImages = async (listing, files) => {
  if (!files.all.length) return { listing, cloudinaryAssets: [] };
  const uploads = await uploadImages(files.all);
  const coverUpload = files.cover ? uploads[0] : null;
  const galleryUploads = uploads.slice(coverUpload ? 1 : 0);
  const photoUrl = coverUpload ? coverUpload.url : listing.photoUrl;
  const photos = [...new Set([
    photoUrl,
    ...listing.photos.filter(url => url !== listing.photoUrl),
    ...galleryUploads.map(({ url }) => url),
  ].filter(Boolean))];
  return {
    listing: { ...listing, photoUrl, photos },
    cloudinaryAssets: uploads.map(({ url, publicId }) => ({ url, publicId })),
  };
};

const showImageUploadError = (error, req, res) => {
  if (error.code === "CLOUDINARY_CONFIGURATION_MISSING") {
    req.session.flashMessage = "Configure Cloudinary credentials to upload images, or provide HTTPS image URLs.";
  } else if (error.code === "CLOUDINARY_UPLOAD_FAILED") {
    req.session.flashMessage = "Cloudinary could not upload the selected image. No listing changes were saved.";
  } else {
    return false;
  }
  const homeId = req.params.homeId || (req.body && req.body.id);
  return res.redirect(homeId
    ? `/host/edit-home/${encodeURIComponent(homeId)}`
    : "/host/add-home");
};

exports.getAddHome = (req, res) => {
  res.render("host/edit-home", {
    pageTitle: "List a property",
    currentPage: "addHome",
    editing: false,
    home: null,
  });
};

exports.getEditHome = async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.homeId)) {
    req.session.flashMessage = "That home does not exist or is not yours to edit.";
    return res.redirect("/host/host-home-list");
  }
  try {
    const home = await Home.findOne({ _id: req.params.homeId, ownerId: req.session.user.id }).lean();
    if (!home) {
      req.session.flashMessage = "That home does not exist or is not yours to edit.";
      return res.redirect("/host/host-home-list");
    }
    res.render("host/edit-home", {
      home,
      pageTitle: "Edit your Home",
      currentPage: "addHome",
      editing: true,
    });
  } catch (error) {
    next(error);
  }
};

exports.getHostHomes = async (req, res, next) => {
  try {
    const homes = await Home.find({ ownerId: req.session.user.id }).sort({ _id: -1 }).lean();
    const registeredHomes = homes.map(withHomeCoverImage);
    const ownedHomeIds = registeredHomes.map(home => home._id);
    const [totalReservations, upcomingReservations, bookedNights, recentReservations] = ownedHomeIds.length
      ? await Promise.all([
        Booking.countDocuments({ homeId: { $in: ownedHomeIds }, status: "confirmed" }),
        Booking.countDocuments({
          homeId: { $in: ownedHomeIds },
          status: "confirmed",
          checkOut: { $gt: new Date() },
        }),
        Booking.aggregate([
          { $match: { homeId: { $in: ownedHomeIds }, status: "confirmed" } },
          { $group: { _id: null, total: { $sum: "$nights" } } },
        ]),
        Booking.find({
          homeId: { $in: ownedHomeIds },
          status: "confirmed",
          checkOut: { $gt: new Date() },
        }).sort({ checkIn: 1 }).limit(5).lean(),
      ]).then(([total, upcoming, nights, reservations]) => [
        total,
        upcoming,
        nights.length ? nights[0].total : 0,
        reservations,
      ])
      : [0, 0, 0, []];
    res.render("host/host-home-list", {
      registeredHomes,
      favoriteIds: (await Favourite.find({ ownerKey: req.session.ownerKey }).select("houseId").lean())
        .map(({ houseId }) => houseId.toString()),
      totalReservations,
      upcomingReservations,
      bookedNights,
      recentReservations,
      pageTitle: "Your host dashboard",
      currentPage: "host-homes",
    });
  } catch (error) {
    next(error);
  }
};

exports.postAddHome = async (req, res, next) => {
  const files = getListingFiles(req);
  const listing = parseListing(req.body, {
    hasUploadedCover: Boolean(files.cover),
    galleryImageCount: files.gallery.length,
  });
  if (!listing) {
    req.session.flashMessage = "Please check each field; prices, capacity, and image URLs or uploads must be valid.";
    return res.redirect("/host/add-home");
  }
  let uploadedImages = [];
  try {
    const prepared = await prepareListingImages(listing, files);
    uploadedImages = prepared.cloudinaryAssets;
    await Home.create({
      ...prepared.listing,
      ownerId: req.session.user.id,
      cloudinaryAssets: uploadedImages,
    });
    req.session.flashMessage = "Your home is now listed.";
    res.redirect("/host/host-home-list");
  } catch (error) {
    if (uploadedImages.length) await removeUploadedImages(uploadedImages);
    if (showImageUploadError(error, req, res)) return;
    next(error);
  }
};

exports.postEditHome = async (req, res, next) => {
  const body = req.body || {};
  const files = getListingFiles(req);
  const listing = parseListing(body, {
    hasUploadedCover: Boolean(files.cover),
    galleryImageCount: files.gallery.length,
  });
  if (!listing) {
    req.session.flashMessage = "Please check each field; prices, capacity, and image URLs or uploads must be valid.";
    return res.redirect(`/host/edit-home/${encodeURIComponent(body.id || "")}?editing=true`);
  }
  if (!mongoose.isValidObjectId(body.id)) {
    req.session.flashMessage = "That home does not exist or is not yours to edit.";
    return res.redirect("/host/host-home-list");
  }
  let uploadedImages = [];
  try {
    const prepared = await prepareListingImages(listing, files);
    uploadedImages = prepared.cloudinaryAssets;
    const update = { $set: prepared.listing };
    if (uploadedImages.length) {
      update.$addToSet = { cloudinaryAssets: { $each: uploadedImages } };
    }
    const home = await Home.findOneAndUpdate(
      { _id: body.id, ownerId: req.session.user.id },
      update,
      { returnDocument: "after", runValidators: true },
    );
    if (!home) {
      if (uploadedImages.length) await removeUploadedImages(uploadedImages);
      req.session.flashMessage = "That home does not exist or is not yours to edit.";
      return res.redirect("/host/host-home-list");
    }
    req.session.flashMessage = "Your home details were updated.";
    res.redirect("/host/host-home-list");
  } catch (error) {
    if (uploadedImages.length) await removeUploadedImages(uploadedImages);
    if (showImageUploadError(error, req, res)) return;
    next(error);
  }
};

exports.postDeleteHome = async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.homeId)) {
    req.session.flashMessage = "That home does not exist or is not yours to delete.";
    return res.redirect("/host/host-home-list");
  }
  try {
    const home = await Home.findOne({ _id: req.params.homeId, ownerId: req.session.user.id })
      .select("_id photoUrl photos cloudinaryAssets");
    if (!home) {
      req.session.flashMessage = "That home does not exist or is not yours to delete.";
      return res.redirect("/host/host-home-list");
    }
    const upcomingBooking = await Booking.exists({
      homeId: home._id,
      status: "confirmed",
      checkOut: { $gt: new Date() },
    });
    if (upcomingBooking) {
      req.session.flashMessage = "This home has an upcoming reservation and cannot be deleted yet.";
      return res.redirect("/host/host-home-list");
    }
    const cloudinaryAssets = home.cloudinaryAssets || [];
    let canRemoveCloudinaryAssets = false;
    if (cloudinaryAssets.length) {
      const imageUrls = cloudinaryAssets.map(({ url }) => url);
      const [hasBookingHistory, hasOtherHomeReferences] = await Promise.all([
        Booking.exists({ homeId: home._id }),
        Home.exists({
          _id: { $ne: home._id },
          $or: [
            { photoUrl: { $in: imageUrls } },
            { photos: { $in: imageUrls } },
          ],
        }),
      ]);
      canRemoveCloudinaryAssets = !hasBookingHistory && !hasOtherHomeReferences;
    }
    await Home.deleteOne({ _id: home._id, ownerId: req.session.user.id });
    await Promise.all([
      Favourite.deleteMany({ houseId: home._id }),
      BookingNight.deleteMany({ homeId: home._id }),
    ]);
    let imageCleanupFailed = false;
    if (canRemoveCloudinaryAssets) {
      try {
        imageCleanupFailed = (await removeUploadedImages(cloudinaryAssets)) > 0;
      } catch (error) {
        imageCleanupFailed = true;
        console.error("Cloudinary cleanup failed after listing deletion:", error.name, error.code || "");
      }
    }
    req.session.flashMessage = imageCleanupFailed
      ? "Your listing was deleted, but some stored images could not be removed."
      : "Your listing was deleted.";
    res.redirect("/host/host-home-list");
  } catch (error) {
    next(error);
  }
};