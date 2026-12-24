const Favourite = require("../Models/favourites");
const Home = require("../Models/home");
const User = require("../Models/user");
const mongoose = require("mongoose");
const { findHomes, countHomes, PAGE_SIZE, clampSearchPage, parseHomeSearch } = require("../utils/homeSearch");
const { PUBLIC_HOME_FILTER, isPublicHome } = require("../utils/homeVisibility");
const { getHomeImages, withHomeCoverImage } = require("../utils/homeImages");
const { PROPERTY_CATEGORIES } = require("../utils/propertyCategories");

const getFavouriteIds = async (ownerKey) => {
  const favourites = await Favourite.find({ ownerKey }).select("houseId").lean();
  return favourites.map(({ houseId }) => houseId.toString());
};

// GET Index Page
exports.getIndex = async (req, res, next) => {
  try {
    const [homes, favoriteIds, storedCategories] = await Promise.all([
      Home.find(PUBLIC_HOME_FILTER).sort({ rating: -1, _id: -1 }).limit(8).lean(),
      getFavouriteIds(req.session.ownerKey),
      Home.distinct("category", PUBLIC_HOME_FILTER),
    ]);
    res.render("store/index", {
      registeredHomes: homes.map(withHomeCoverImage),
      categoryOptions: [...new Set([...PROPERTY_CATEGORIES, ...storedCategories.filter(Boolean)])].sort(),
      favoriteIds,
      pageTitle: "Find your place",
      currentPage: "index",
    });
  } catch (error) {
    next(error);
  }
};

// GET Homes List
exports.getHomes = async (req, res, next) => {
  try {
    const search = parseHomeSearch(req.query);
    if (search.error) {
      req.session.flashMessage = search.error;
      return res.redirect("/homes");
    }
    const [totalHomes, favoriteIds, storedCategories] = await Promise.all([
      countHomes(search),
      getFavouriteIds(req.session.ownerKey),
      Home.distinct("category", PUBLIC_HOME_FILTER),
    ]);
    const pageCount = Math.max(1, Math.ceil(totalHomes / PAGE_SIZE));
    const page = clampSearchPage(search.page, totalHomes);
    const registeredHomes = (await findHomes(search, { limit: PAGE_SIZE, page }))
      .map(withHomeCoverImage);
    res.render("store/home-list", {
      registeredHomes,
      categoryOptions: [...new Set([...PROPERTY_CATEGORIES, ...storedCategories.filter(Boolean)])].sort(),
      favoriteIds,
      filters: search,
      pagination: {
        page,
        pages: pageCount,
        total: totalHomes,
      },
      pageTitle: "Explore stays",
      currentPage: "homes",
    });
  } catch (error) {
    next(error);
  }
};

exports.getHomeSearch = async (req, res, next) => {
  const search = parseHomeSearch(req.query);
  if (search.error) return res.status(400).json({ error: search.error });
  try {
    const [totalHomes, favoriteIds] = await Promise.all([
      countHomes(search),
      req.session.ownerKey ? getFavouriteIds(req.session.ownerKey) : [],
    ]);
    const pages = Math.max(1, Math.ceil(totalHomes / PAGE_SIZE));
    const page = clampSearchPage(search.page, totalHomes);
    const homes = await findHomes(search, { limit: PAGE_SIZE, page });
    return res.json({
      favoriteIds,
      pagination: {
        page,
        pages,
        total: totalHomes,
      },
      homes: homes.map((home) => {
        const imageUrls = getHomeImages(home);
        return {
          id: home._id.toString(),
          name: home.houseName || home.title,
          location: home.location || home.city || home.cityName || home.address || home.addressLine || home.streetAddress || "Location not provided",
          price: home.price,
          category: home.category || "Home",
          imageUrl: imageUrls[0] || null,
          guests: Number.isInteger(Number(home.maxGuests)) && Number(home.maxGuests) > 0
            ? Number(home.maxGuests)
            : 2,
          rating: home.rating ?? null,
          bedrooms: home.bedrooms ?? null,
          bathrooms: home.bathrooms ?? null,
        };
      }),
    });
  } catch (error) {
    return next(error);
  }
};

// GET Favourite List
exports.getFavouriteList = async (req, res, next) => {
  try {
    const favourites = await Favourite.find({ ownerKey: req.session.ownerKey })
      .populate({ path: "houseId", match: PUBLIC_HOME_FILTER })
      .lean();
    const favouriteHomes = favourites
      .map(({ houseId }) => houseId)
      .filter(Boolean)
      .map(withHomeCoverImage);
    res.render("store/favourite-list", {
      favouriteHomes,
      favoriteIds: favouriteHomes.map(({ _id }) => _id.toString()),
      pageTitle: "Your wishlists",
      currentPage: "favourites",
    });
  } catch (error) {
    next(error);
  }
};

exports.postToggleFavourite = async (req, res, next) => {
  const body = req.body || {};
  const homeId = body.homeId || body.id;
  if (!mongoose.isValidObjectId(homeId)) {
    return res.status(400).json({ error: "Invalid home." });
  }
  try {
    const homeExists = await Home.exists({ _id: homeId });
    if (!homeExists) return res.status(404).json({ error: "Home not found." });

    const existing = await Favourite.findOne({
      ownerKey: req.session.ownerKey,
      houseId: homeId,
    });
    if (existing) {
      await existing.deleteOne();
      return res.json({ saved: false, favoriteCount: await Favourite.countDocuments({ ownerKey: req.session.ownerKey }) });
    }

    await Favourite.updateOne(
      { ownerKey: req.session.ownerKey, houseId: homeId },
      { $setOnInsert: {
        ownerKey: req.session.ownerKey,
        houseId: homeId,
        userId: req.session.user ? req.session.user.id : null,
      } },
      { upsert: true },
    );
    return res.json({ saved: true, favoriteCount: await Favourite.countDocuments({ ownerKey: req.session.ownerKey }) });
  } catch (error) {
    next(error);
  }
};

exports.postAddToFavourite = async (req, res, next) => {
  const body = req.body || {};
  const homeId = body.homeId || body.id;
  if (!mongoose.isValidObjectId(homeId)) {
    req.session.flashMessage = "That home could not be saved.";
    return res.redirect("/homes");
  }
  try {
    const homeExists = await Home.exists({ _id: homeId });
    if (!homeExists) {
      req.session.flashMessage = "That home could not be found.";
      return res.redirect("/homes");
    }
    await Favourite.updateOne(
      { ownerKey: req.session.ownerKey, houseId: homeId },
      { $setOnInsert: {
        ownerKey: req.session.ownerKey,
        houseId: homeId,
        userId: req.session.user ? req.session.user.id : null,
      } },
      { upsert: true },
    );
    res.redirect("/favourites");
  } catch (error) {
    next(error);
  }
};

exports.postRemoveFromFavourite = async (req, res, next) => {
  const homeId = req.params.homeId;
  if (!mongoose.isValidObjectId(homeId)) {
    return res.status(400).send("Invalid home.");
  }
  try {
    await Favourite.deleteOne({ houseId: homeId, ownerKey: req.session.ownerKey });
    res.redirect("/favourites");
  } catch (error) {
    next(error);
  }
};

// GET Home Details
exports.getHomeDetails = async (req, res, next) => {
  const homeId = req.params.homeId;
  try {
    if (!mongoose.isValidObjectId(homeId)) return res.redirect("/homes");
    const home = await Home.findOne({ $and: [{ _id: homeId }, PUBLIC_HOME_FILTER] }).lean();
    if (!home || !isPublicHome(home)) return res.redirect("/homes");
    const isFavourite = await Favourite.exists({ ownerKey: req.session.ownerKey, houseId: homeId });
    const host = home.ownerId && mongoose.isValidObjectId(home.ownerId)
      ? await User.findById(home.ownerId).select("fullName").lean()
      : null;
    res.render("store/home-detail", {
      home,
      galleryPhotos: getHomeImages(home),
      hostName: host ? host.fullName : null,
      isFavourite: Boolean(isFavourite),
      pageTitle: "Home Detail",
      currentPage: "homes",
    });
  } catch (error) {
    next(error);
  }
};