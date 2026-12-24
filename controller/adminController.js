const mongoose = require("mongoose");
const User = require("../Models/user");
const Home = require("../Models/home");
const Booking = require("../Models/booking");
const AdminAudit = require("../Models/adminAudit");
const BookingNight = require("../Models/bookingNight");
const { ROLE_PERMISSIONS } = require("../utils/auth");
const { recordAdminAction } = require("../utils/adminAudit");
const { PUBLIC_HOME_FILTER } = require("../utils/homeVisibility");
const { PROPERTY_CATEGORIES } = require("../utils/propertyCategories");
const { getHomeImages } = require("../utils/homeImages");
const cloudinaryStorage = require("../utils/cloudinaryStorage");

const PAGE_SIZE = 20;
const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const getPage = (query) => {
  const page = Number(query.page || 1);
  return Number.isSafeInteger(page) && page > 0 ? page : 1;
};

const pagination = (page, total) => ({ page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), total });

exports.getDashboard = async (req, res, next) => {
  try {
    const [totalUsers, totalHosts, totalProperties, publishedProperties, draftProperties, unpublishedProperties,
      totalBookings, confirmedBookings, cancelledBookings, recentUsers, recentBookings, recentHomes,
      userGrowth, propertyGrowth, trend, bookingStatuses, popularLocations, categories] = await Promise.all([
      User.countDocuments({}),
      User.countDocuments({ role: "HOST" }),
      Home.countDocuments({}),
      Home.countDocuments(PUBLIC_HOME_FILTER),
      Home.countDocuments({ listingStatus: "DRAFT" }),
      Home.countDocuments({ listingStatus: "UNPUBLISHED" }),
      Booking.countDocuments({}),
      Booking.countDocuments({ status: "confirmed" }),
      Booking.countDocuments({ status: "cancelled" }),
      User.find({}).sort({ createdAt: -1 }).limit(6).select("fullName email role createdAt").lean(),
      Booking.find({}).sort({ createdAt: -1 }).limit(8).populate("homeId", "houseName").lean(),
      Home.find({}).sort({ createdAt: -1, _id: -1 }).limit(6)
        .populate("ownerId", "fullName email").lean(),
      User.aggregate([
        { $match: { createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      Home.aggregate([
        { $match: { createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      Booking.aggregate([
        { $match: { createdAt: { $gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      Booking.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      Home.aggregate([
        { $group: { _id: { $ifNull: ["$city", "$location"] }, count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
        { $limit: 8 },
      ]),
      Home.aggregate([
        { $group: { _id: { $ifNull: ["$category", "Home"] }, count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
      ]),
    ]);
    res.render("admin/dashboard", {
      pageTitle: "Control Center",
      currentPage: "admin",
      stats: {
        totalUsers, totalHosts, totalProperties, publishedProperties, draftProperties,
        unpublishedProperties, totalBookings, confirmedBookings, cancelledBookings,
      },
      recentUsers,
      recentBookings,
      recentHomes,
      userGrowth,
      propertyGrowth,
      trend,
      bookingStatuses,
      popularLocations,
      categories,
    });
  } catch (error) { next(error); }
};

exports.getUsers = async (req, res, next) => {
  try {
    const page = getPage(req.query);
    const search = String(req.query.q || "").trim();
    const role = String(req.query.role || "").trim();
    const status = String(req.query.status || "").trim();
    const filter = {};
    if (search) filter.$or = [
      { fullName: { $regex: escapeRegex(search), $options: "i" } },
      { email: { $regex: escapeRegex(search), $options: "i" } },
    ];
    if (["SUPER_ADMIN", "ADMIN", "HOST", "USER"].includes(role)) filter.role = role;
    if (["ACTIVE", "BLOCKED"].includes(status)) filter.accountStatus = status;
    const [users, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE)
        .select("fullName email role accountStatus createdAt").lean(),
      User.countDocuments(filter),
    ]);
    res.render("admin/users", {
      pageTitle: "User management",
      currentPage: "admin-users",
      users,
      filters: { q: search, role, status },
      pagination: pagination(page, total),
      superAdminCount: await User.countDocuments({ role: "SUPER_ADMIN", accountStatus: "ACTIVE" }),
    });
  } catch (error) { next(error); }
};

exports.getUserDetails = async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.userId)) return res.status(404).send("User not found.");
  try {
    const [user, propertyCount, bookingCount] = await Promise.all([
      User.findById(req.params.userId).select("fullName email role accountStatus createdAt updatedAt").lean(),
      Home.countDocuments({ ownerId: req.params.userId }),
      Booking.countDocuments({ userId: req.params.userId }),
    ]);
    if (!user) return res.status(404).send("User not found.");
    res.render("admin/user-details", {
      pageTitle: "User details",
      currentPage: "admin-users",
      user,
      propertyCount,
      bookingCount,
    });
  } catch (error) { next(error); }
};

exports.getHosts = async (req, res, next) => {
  try {
    const page = getPage(req.query);
    const search = String(req.query.q || "").trim();
    const ownerIds = await Home.distinct("ownerId", { ownerId: { $ne: null } });
    const filter = {
      $or: [
        { role: "HOST" },
        { _id: { $in: ownerIds } },
      ],
    };
    if (search) {
      filter.$and = [{
        $or: [
          { fullName: { $regex: escapeRegex(search), $options: "i" } },
          { email: { $regex: escapeRegex(search), $options: "i" } },
        ],
      }];
    }
    const [hosts, total] = await Promise.all([
      User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE)
        .select("fullName email role accountStatus createdAt").lean(),
      User.countDocuments(filter),
    ]);
    const counts = hosts.length ? await Home.aggregate([
      { $match: { ownerId: { $in: hosts.map((host) => host._id) } } },
      { $group: { _id: "$ownerId", count: { $sum: 1 } } },
    ]) : [];
    const propertyCounts = new Map(counts.map((entry) => [entry._id.toString(), entry.count]));
    res.render("admin/hosts", {
      pageTitle: "Host management",
      currentPage: "admin-hosts",
      hosts: hosts.map((host) => ({ ...host, propertyCount: propertyCounts.get(host._id.toString()) || 0 })),
      filters: { q: search },
      pagination: pagination(page, total),
    });
  } catch (error) { next(error); }
};

exports.postBlockUser = async (req, res, next) => {
  try {
    const target = await User.findById(req.params.userId);
    if (!target) return res.status(404).json({ error: "User not found." });
    if (target._id.toString() === req.user.id) return res.status(400).json({ error: "You cannot block your own account." });
    if (target.role === "SUPER_ADMIN") {
      if (req.user.role !== "SUPER_ADMIN") {
        return res.status(403).json({ error: "Only a Super Admin can change a Super Admin account." });
      }
      const activeSuperAdmins = await User.countDocuments({ role: "SUPER_ADMIN", accountStatus: "ACTIVE" });
      if (target.accountStatus !== "BLOCKED" && activeSuperAdmins <= 1) {
        return res.status(400).json({ error: "The last active Super Admin cannot be blocked." });
      }
    }
    target.accountStatus = "BLOCKED";
    await target.save();
    await recordAdminAction(req, "USER_BLOCK", "USER", target._id);
    req.session.flashMessage = "The user account was blocked.";
    res.redirect("/admin/users");
  } catch (error) { next(error); }
};

exports.postUnblockUser = async (req, res, next) => {
  try {
    const target = await User.findById(req.params.userId);
    if (!target) return res.status(404).json({ error: "User not found." });
    if (target.role === "SUPER_ADMIN" && req.user.role !== "SUPER_ADMIN") {
      return res.status(403).json({ error: "Only a Super Admin can change a Super Admin account." });
    }
    target.accountStatus = "ACTIVE";
    await target.save();
    await recordAdminAction(req, "USER_UNBLOCK", "USER", target._id);
    req.session.flashMessage = "The user account was unblocked.";
    res.redirect("/admin/users");
  } catch (error) { next(error); }
};

exports.postChangeRole = async (req, res, next) => {
  try {
    const role = String(req.body.role || "");
    if (!["SUPER_ADMIN", "ADMIN", "HOST", "USER"].includes(role)) return res.status(400).json({ error: "Invalid role." });
    const target = await User.findById(req.params.userId);
    if (!target) return res.status(404).json({ error: "User not found." });
    if (target._id.toString() === req.user.id) return res.status(403).json({ error: "Administrators cannot change their own role." });
    if (target.role === "SUPER_ADMIN" && role !== "SUPER_ADMIN") {
      const count = await User.countDocuments({ role: "SUPER_ADMIN", accountStatus: "ACTIVE" });
      if (count <= 1) return res.status(400).json({ error: "The last active Super Admin cannot be demoted." });
    }
    if (req.user.role !== "SUPER_ADMIN" && role === "SUPER_ADMIN") {
      return res.status(403).json({ error: "Only a Super Admin can assign the Super Admin role." });
    }
    const previousRole = target.role || "USER";
    target.role = role;
    await target.save();
    await recordAdminAction(req, "ROLE_CHANGE", "ROLE", target._id, { previousRole, newRole: role });
    req.session.flashMessage = "The role was updated.";
    res.redirect("/admin/users");
  } catch (error) { next(error); }
};

exports.getProperties = async (req, res, next) => {
  try {
    const page = getPage(req.query);
    const search = String(req.query.q || "").trim();
    const status = ["DRAFT", "PUBLISHED", "UNPUBLISHED"].includes(req.query.status)
      ? req.query.status : "";
    const category = typeof req.query.category === "string" && req.query.category.length <= 60
      ? req.query.category.trim() : "";
    const sort = ["price-asc", "price-desc", "oldest"].includes(req.query.sort)
      ? req.query.sort : "newest";
    const criteria = [];
    if (search) criteria.push({ $or: [
      { houseName: { $regex: escapeRegex(search), $options: "i" } },
      { location: { $regex: escapeRegex(search), $options: "i" } },
      { city: { $regex: escapeRegex(search), $options: "i" } },
      { address: { $regex: escapeRegex(search), $options: "i" } },
    ] });
    if (status === "PUBLISHED") criteria.push(PUBLIC_HOME_FILTER);
    else if (status) criteria.push({ listingStatus: status });
    if (category) criteria.push({ category });
    const filter = criteria.length ? { $and: criteria } : {};
    const sortOrder = sort === "price-asc"
      ? { _adminSortPrice: 1, _id: 1 }
      : sort === "price-desc"
        ? { _adminSortPrice: -1, _id: 1 }
        : sort === "oldest"
          ? { createdAt: 1, _id: 1 }
          : { createdAt: -1, _id: -1 };
    const [homes, total, storedCategories] = await Promise.all([
      Home.aggregate([
        { $match: filter },
        { $set: { _adminSortPrice: { $convert: { input: "$price", to: "double", onError: null, onNull: null } } } },
        { $sort: sortOrder },
        { $skip: (page - 1) * PAGE_SIZE },
        { $limit: PAGE_SIZE },
        {
          $lookup: {
            from: User.collection.name,
            localField: "ownerId",
            foreignField: "_id",
            as: "_owner",
          },
        },
        { $set: { ownerId: { $ifNull: [{ $arrayElemAt: ["$_owner", 0] }, "$ownerId"] } } },
        { $unset: ["_owner", "_adminSortPrice"] },
      ]).exec(),
      Home.countDocuments(filter),
      Home.distinct("category"),
    ]);
    res.render("admin/properties", {
      pageTitle: "Property management",
      currentPage: "admin-properties",
      homes,
      categories: [...new Set([...PROPERTY_CATEGORIES, ...storedCategories.filter(Boolean)])].sort(),
      filters: { q: search, status, category, sort },
      pagination: pagination(page, total),
    });
  } catch (error) { next(error); }
};

exports.getPropertyDetails = async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.homeId)) return res.status(404).send("Property not found.");
  try {
    const home = await Home.findById(req.params.homeId).populate("ownerId", "fullName email role").lean();
    if (!home) return res.status(404).send("Property not found.");
    const bookingCount = await Booking.countDocuments({ homeId: home._id });
    res.render("admin/property-details", {
      pageTitle: "Property details",
      currentPage: "admin-properties",
      home,
      bookingCount,
      listingStatus: home.listingStatus || "PUBLISHED",
      imageUrls: getHomeImages(home),
    });
  } catch (error) { next(error); }
};

exports.postSetPropertyVisibility = async (req, res, next) => {
  const listingStatus = String(req.body.listingStatus || "");
  if (!["DRAFT", "PUBLISHED", "UNPUBLISHED"].includes(listingStatus)) {
    return res.status(400).json({ error: "Choose a valid publication status." });
  }
  if (!mongoose.isValidObjectId(req.params.homeId)) return res.status(404).send("Property not found.");
  try {
    const home = await Home.findById(req.params.homeId);
    if (!home) return res.status(404).json({ error: "Property not found." });
    const previousStatus = home.listingStatus || "PUBLISHED";
    if (previousStatus !== listingStatus) {
      home.listingStatus = listingStatus;
      await home.save();
      await recordAdminAction(req, "PROPERTY_VISIBILITY_CHANGE", "HOME", home._id, {
        previousStatus,
        newStatus: listingStatus,
      });
    }
    req.session.flashMessage = `Property is now ${listingStatus.toLowerCase()}.`;
    return res.redirect("/admin/properties");
  } catch (error) { return next(error); }
};

exports.postRemoveProperty = async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.homeId)) return res.status(404).send("Property not found.");
  try {
    const home = await Home.findById(req.params.homeId);
    if (!home) return res.status(404).json({ error: "Property not found." });
    const upcoming = await Booking.exists({
      homeId: home._id,
      status: "confirmed",
      checkOut: { $gt: new Date() },
    });
    if (upcoming) return res.status(409).json({ error: "Cannot remove a property with active or upcoming bookings." });
    const assets = Array.isArray(home.cloudinaryAssets) ? home.cloudinaryAssets : [];
    const [hasBookingHistory, hasOtherHomeReferences] = await Promise.all([
      Booking.exists({ homeId: home._id }),
      assets.some((asset) => asset && asset.url)
        ? Home.exists({
          _id: { $ne: home._id },
          $or: [
            { photoUrl: { $in: assets.filter((asset) => asset && asset.url).map(({ url }) => url) } },
            { photos: { $in: assets.filter((asset) => asset && asset.url).map(({ url }) => url) } },
            { "cloudinaryAssets.url": { $in: assets.filter((asset) => asset && asset.url).map(({ url }) => url) } },
          ],
        })
        : null,
    ]);
    await BookingNight.deleteMany({ homeId: home._id });
    await Home.deleteOne({ _id: home._id });
    let imageCleanupSucceeded = true;
    if (!hasBookingHistory && !hasOtherHomeReferences && assets.some((asset) => asset && asset.url)) {
      try {
        imageCleanupSucceeded = (await cloudinaryStorage.removeUploadedImages(
          assets.filter((asset) => asset && asset.url && asset.publicId),
        )) === 0;
      } catch (error) {
        imageCleanupSucceeded = false;
        console.error("Property was removed but Cloudinary cleanup failed:", error.name, error.code || "");
      }
    }
    await recordAdminAction(req, "PROPERTY_SAFE_REMOVE", "HOME", home._id, { houseName: home.houseName });
    req.session.flashMessage = imageCleanupSucceeded
      ? "The property was removed safely."
      : "The property was removed, but some Cloudinary images could not be cleaned up.";
    res.redirect("/admin/properties");
  } catch (error) { next(error); }
};

exports.getBookings = async (req, res, next) => {
  try {
    const page = getPage(req.query);
    const status = String(req.query.status || "").trim();
    const search = String(req.query.q || "").trim();
    const criteria = [];
    if (["confirmed", "cancelled"].includes(status)) criteria.push({ status });
    if (search) {
      const regex = { $regex: escapeRegex(search), $options: "i" };
      const [users, homes] = await Promise.all([
        User.find({ $or: [{ fullName: regex }, { email: regex }] }).select("_id").lean(),
        Home.find({ $or: [{ houseName: regex }, { location: regex }] }).select("_id").lean(),
      ]);
      criteria.push({
        $or: [
          { "homeSnapshot.houseName": regex },
          { "homeSnapshot.location": regex },
          { homeId: { $in: homes.map((home) => home._id) } },
          { userId: { $in: users.map((user) => user._id) } },
        ],
      });
    }
    const filter = criteria.length ? { $and: criteria } : {};
    const [bookings, total] = await Promise.all([
      Booking.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE)
        .populate("homeId", "houseName location photoUrl").populate("userId", "fullName email").lean(),
      Booking.countDocuments(filter),
    ]);
    res.render("admin/bookings", {
      pageTitle: "Booking management",
      currentPage: "admin-bookings",
      bookings,
      filters: { status, q: search },
      pagination: pagination(page, total),
    });
  } catch (error) { next(error); }
};

exports.getBookingDetails = async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.bookingId)) return res.status(404).send("Booking not found.");
  try {
    const booking = await Booking.findById(req.params.bookingId)
      .populate("homeId", "houseName location photoUrl")
      .populate("userId", "fullName email")
      .lean();
    if (!booking) return res.status(404).send("Booking not found.");
    res.render("admin/booking-details", {
      pageTitle: "Booking details",
      currentPage: "admin-bookings",
      booking,
    });
  } catch (error) { next(error); }
};

exports.postCancelBooking = async (req, res, next) => {
  const session = await mongoose.startSession();
  try {
    let booking;
    await session.withTransaction(async () => {
      booking = await Booking.findOne({ _id: req.params.bookingId, status: "confirmed" }).session(session);
      if (!booking) throw Object.assign(new Error("Booking not found or already cancelled."), { statusCode: 404 });
      booking.status = "cancelled";
      await booking.save({ session });
      await BookingNight.deleteMany({ bookingId: booking._id }).session(session);
    });
    await recordAdminAction(req, "BOOKING_CANCEL", "BOOKING", booking._id, { homeId: String(booking.homeId) });
    req.session.flashMessage = "The booking was cancelled and nights were released.";
    res.redirect("/admin/bookings");
  } catch (error) {
    if (error.statusCode) return res.status(error.statusCode).json({ error: error.message });
    next(error);
  } finally {
    await session.endSession();
  }
};

exports.getPermissions = (req, res) => {
  res.render("admin/permissions", {
    pageTitle: "Permission matrix",
    currentPage: "admin-permissions",
    rolePermissions: Object.fromEntries(Object.entries(ROLE_PERMISSIONS).map(([role, permissions]) => [role, [...permissions]])),
  });
};

exports.getAudit = async (req, res, next) => {
  try {
    const page = getPage(req.query);
    const action = String(req.query.action || "").trim();
    const filter = action ? { action } : {};
    const [logs, total] = await Promise.all([
      AdminAudit.find(filter).sort({ createdAt: -1 }).skip((page - 1) * PAGE_SIZE).limit(PAGE_SIZE).lean(),
      AdminAudit.countDocuments(filter),
    ]);
    res.render("admin/audit", {
      pageTitle: "Administrative audit",
      currentPage: "admin-audit",
      logs,
      filters: { action },
      pagination: pagination(page, total),
    });
  } catch (error) { next(error); }
};

exports.getReports = async (req, res, next) => {
  try {
    const since = new Date(Date.now() - 365 * 24 * 60 * 60 * 1000);
    const [users, properties, bookings, statuses, locations, categories] = await Promise.all([
      User.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      Home.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      Booking.aggregate([
        { $match: { createdAt: { $gte: since } } },
        { $group: { _id: { $dateToString: { format: "%Y-%m", date: "$createdAt" } }, count: { $sum: 1 }, demoAmount: { $sum: "$totalPrice" } } },
        { $sort: { _id: 1 } },
      ]),
      Booking.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }, { $sort: { _id: 1 } }]),
      Home.aggregate([
        { $group: { _id: { $ifNull: ["$city", "$location"] }, count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
        { $limit: 10 },
      ]),
      Home.aggregate([
        { $group: { _id: { $ifNull: ["$category", "Home"] }, count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
      ]),
    ]);
    res.render("admin/reports", {
      pageTitle: "Reports and analytics",
      currentPage: "admin-reports",
      reports: { users, properties, bookings, statuses, locations, categories },
    });
  } catch (error) { next(error); }
};

exports.getSettings = (req, res) => {
  res.render("admin/settings", {
    pageTitle: "Admin settings",
    currentPage: "admin-settings",
    settings: {
      environment: process.env.NODE_ENV || "development",
      secureCookies: process.env.NODE_ENV === "production",
      loginAttemptsPerWindow: 10,
      loginWindowMinutes: 15,
      resetTokenMinutes: 30,
      cloudinaryConfigured: Boolean(
        process.env.CLOUDINARY_CLOUD_NAME
        && process.env.CLOUDINARY_API_KEY
        && process.env.CLOUDINARY_API_SECRET
      ),
      passwordResetEmailConfigured: Boolean(
        process.env.SMTP_HOST && process.env.SMTP_PORT && process.env.MAIL_FROM && process.env.APP_BASE_URL
      ),
      paymentsEnabled: false,
    },
  });
};
