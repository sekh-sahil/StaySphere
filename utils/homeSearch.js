const Home = require("../Models/home");
const Booking = require("../Models/booking");
const BookingNight = require("../Models/bookingNight");
const bookingRules = require("./bookingRules");
const { PUBLIC_HOME_FILTER } = require("./homeVisibility");

const SORTS = new Set(["recommended", "newest", "price-asc", "price-desc", "rating-desc"]);
const PAGE_SIZE = 12;
const SEARCH_FIELDS = ["houseName", "title", "location", "city", "cityName", "address", "addressLine", "streetAddress"];

const clampSearchPage = (page, total) => Math.min(page, Math.max(1, Math.ceil(total / PAGE_SIZE)));
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const parseOptionalNumber = (value, label, { integer = false } = {}) => {
  if (value === undefined || value === null || value === "") return { value: null };
  if (typeof value !== "string" && typeof value !== "number") return { error: `Enter a valid ${label}.` };
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || (integer && !Number.isInteger(parsed))) {
    return { error: `Enter a valid ${label}.` };
  }
  return { value: parsed };
};

const parseHomeSearch = (query = {}) => {
  const rawTerm = query.q === undefined ? "" : query.q;
  if (typeof rawTerm !== "string") return { error: "Enter a valid location or property name." };
  const term = rawTerm.trim();
  if (term.length > 100) return { error: "Search text must be 100 characters or fewer." };

  const minPriceResult = parseOptionalNumber(query.minPrice, "minimum price");
  if (minPriceResult.error) return minPriceResult;
  const maxPriceResult = parseOptionalNumber(query.maxPrice, "maximum price");
  if (maxPriceResult.error) return maxPriceResult;
  const guestsResult = parseOptionalNumber(query.guests, "guest count", { integer: true });
  if (guestsResult.error || guestsResult.value > 50) return { error: "Guest count must be between 1 and 50." };
  if (guestsResult.value === 0) return { error: "Guest count must be between 1 and 50." };
  if (minPriceResult.value !== null && maxPriceResult.value !== null
      && minPriceResult.value > maxPriceResult.value) {
    return { error: "Minimum price cannot exceed maximum price." };
  }

  const rawCategory = query.category === undefined ? "" : query.category;
  if (typeof rawCategory !== "string") return { error: "Choose a valid property type." };
  const category = rawCategory.trim();
  if (category.length > 60) return { error: "Choose a valid property type." };

  const rawSort = query.sort === undefined || query.sort === "" ? "recommended" : query.sort;
  if (typeof rawSort !== "string" || !SORTS.has(rawSort)) return { error: "Choose a valid sort order." };

  const rawPage = query.page === undefined || query.page === "" ? "1" : query.page;
  const page = Number(rawPage);
  if (!Number.isSafeInteger(page) || page < 1) return { error: "Choose a valid results page." };

  const rawCheckIn = typeof query.checkIn === "string" ? query.checkIn : "";
  const rawCheckOut = typeof query.checkOut === "string" ? query.checkOut : "";
  let checkInDate = null;
  let checkOutDate = null;
  if (rawCheckIn || rawCheckOut) {
    checkInDate = bookingRules.parseDateInput(rawCheckIn);
    checkOutDate = bookingRules.parseDateInput(rawCheckOut);
    if (!checkInDate || !checkOutDate) return { error: "Choose both valid check-in and check-out dates." };
    const nights = bookingRules.getNights(checkInDate, checkOutDate);
    if (!nights) return { error: "Check-out must be after check-in." };
    if (nights > bookingRules.MAX_STAY_NIGHTS) return { error: "Availability searches cannot exceed 365 nights." };
  }

  return {
    q: term,
    term,
    minPrice: minPriceResult.value,
    maxPrice: maxPriceResult.value,
    guests: guestsResult.value,
    category,
    sort: rawSort,
    page,
    checkIn: rawCheckIn,
    checkOut: rawCheckOut,
    checkInDate,
    checkOutDate,
  };
};

const buildMongoFilter = (search) => {
  const conditions = [PUBLIC_HOME_FILTER];
  if (search.term) {
    const expression = escapeRegex(search.term);
    conditions.push({
      $or: SEARCH_FIELDS.map((field) => ({
        [field]: { $regex: expression, $options: "i" },
      })),
    });
  }
  if (search.category) conditions.push({ _searchCategory: search.category });
  if (search.guests !== null) conditions.push({ _searchGuests: { $gte: search.guests } });
  if (search.minPrice !== null || search.maxPrice !== null) {
    const price = {};
    if (search.minPrice !== null) price.$gte = search.minPrice;
    if (search.maxPrice !== null) price.$lte = search.maxPrice;
    conditions.push({ _searchPrice: price });
  }
  return conditions.length ? { $and: conditions } : {};
};

const buildHomeSearchPipeline = (search, { limit, skip = 0 } = {}) => {
  const pipeline = [];
  pipeline.push({
    $set: {
      _searchCategory: { $ifNull: ["$category", "Home"] },
      _searchPrice: { $convert: { input: "$price", to: "double", onError: null, onNull: null } },
      _searchGuests: {
        $convert: {
          input: { $ifNull: ["$maxGuests", 2] },
          to: "int",
          onError: null,
          onNull: null,
        },
      },
      _searchRating: { $convert: { input: "$rating", to: "double", onError: null, onNull: null } },
    },
  });
  pipeline.push({ $match: buildMongoFilter(search) });
  if (search.checkInDate && search.checkOutDate) {
    pipeline.push({
      $lookup: {
        from: Booking.collection.name,
        let: { homeId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$homeId", "$$homeId"] },
                  { $eq: ["$status", "confirmed"] },
                  { $lt: ["$checkIn", search.checkOutDate] },
                  { $gt: ["$checkOut", search.checkInDate] },
                ],
              },
            },
          },
          { $limit: 1 },
        ],
        as: "_overlappingBookings",
      },
    });
    pipeline.push({ $match: { _overlappingBookings: { $size: 0 } } });
    pipeline.push({
      $lookup: {
        from: BookingNight.collection.name,
        let: { homeId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: {
                $and: [
                  { $eq: ["$homeId", "$$homeId"] },
                  { $gte: ["$date", search.checkInDate] },
                  { $lt: ["$date", search.checkOutDate] },
                ],
              },
            },
          },
          { $limit: 1 },
        ],
        as: "_overlappingBookingNights",
      },
    });
    pipeline.push({ $match: { _overlappingBookingNights: { $size: 0 } } });
  }
  const sort = search.sort === "price-asc"
    ? { _searchPrice: 1, _id: 1 }
    : search.sort === "price-desc"
      ? { _searchPrice: -1, _id: 1 }
      : search.sort === "rating-desc"
        ? { _searchRating: -1, _id: 1 }
        : search.sort === "newest" || !search.term
          ? { createdAt: -1, _id: -1 }
          : null;
  if (sort) pipeline.push({ $sort: sort });
  if (Number.isInteger(skip) && skip > 0) pipeline.push({ $skip: skip });
  if (Number.isInteger(limit) && limit > 0) pipeline.push({ $limit: limit });
  pipeline.push({
    $unset: [
      "_searchCategory",
      "_searchPrice",
      "_searchGuests",
      "_searchRating",
      "_overlappingBookings",
      "_overlappingBookingNights",
    ],
  });
  return pipeline;
};

const findHomes = (search, { limit = PAGE_SIZE, page = search.page || 1 } = {}) => {
  return Home.aggregate(buildHomeSearchPipeline(search, { limit, skip: (page - 1) * limit })).exec();
};

const countHomes = async (search) => {
  const pipeline = buildHomeSearchPipeline(search);
  for (let index = pipeline.length - 1; index >= 0; index -= 1) {
    if (pipeline[index].$skip || pipeline[index].$limit) pipeline.splice(index, 1);
  }
  pipeline.push({ $count: "total" });
  const result = await Home.aggregate(pipeline).exec();
  return result[0]?.total || 0;
};

module.exports = {
  buildHomeSearchPipeline,
  buildMongoFilter,
  clampSearchPage,
  countHomes,
  findHomes,
  PAGE_SIZE,
  parseHomeSearch,
};
