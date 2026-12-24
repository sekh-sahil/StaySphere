const { PROPERTY_CATEGORIES } = require("./propertyCategories");

const STATUSES = new Set(["DRAFT", "PUBLISHED", "UNPUBLISHED"]);
const MAX_PRICE = 100000000;
const MAX_IMAGES = 9;
const MAX_AMENITIES = 30;
const CATEGORY_VALUES = new Set([...PROPERTY_CATEGORIES, "Other"]);

const parseBoundedNumber = (value, { min, max, integer = false }) => {
  if (typeof value !== "string" || value.trim() === "") return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max || (integer && !Number.isInteger(parsed))) {
    return null;
  }
  return parsed;
};

const parsePropertyInput = (body = {}) => {
  const houseName = String(body.houseName || "").trim();
  const location = String(body.location || "").trim();
  const address = String(body.address || "").trim();
  const description = String(body.description || "").trim();
  const requestedCategory = String(body.category || "").trim();
  const customCategory = String(body.customCategory || "").trim();
  const category = requestedCategory === "Other" ? customCategory : requestedCategory;
  const price = parseBoundedNumber(body.price, { min: 1, max: MAX_PRICE });
  const maxGuests = parseBoundedNumber(body.maxGuests, { min: 1, max: 50, integer: true });
  const bedrooms = parseBoundedNumber(body.bedrooms, { min: 0, max: 100, integer: true });
  const bathrooms = parseBoundedNumber(body.bathrooms, { min: 0, max: 100 });
  const amenities = String(body.amenities || "")
    .split(/[,\r\n]/)
    .map((amenity) => amenity.trim())
    .filter(Boolean);
  const houseRules = String(body.houseRules || "").trim();
  const checkInInfo = String(body.checkInInfo || "").trim();
  const checkOutInfo = String(body.checkOutInfo || "").trim();
  const listingStatus = String(body.listingStatus || "DRAFT").trim();

  if (!houseName || houseName.length > 120
      || !location || location.length > 160
      || !address || address.length > 500
      || !description || description.length > 5000
      || !category || category.length > 60
      || !CATEGORY_VALUES.has(requestedCategory)
      || (requestedCategory === "Other" && PROPERTY_CATEGORIES.includes(customCategory))
      || price === null || maxGuests === null || bedrooms === null || bathrooms === null
      || !Number.isInteger(bathrooms * 2)
      || amenities.length > MAX_AMENITIES
      || amenities.some((amenity) => amenity.length > 60)
      || houseRules.length > 3000
      || checkInInfo.length > 160
      || checkOutInfo.length > 160
      || !STATUSES.has(listingStatus)) {
    return { error: "Review the required fields, category, price, guest capacity, room counts, and publication status." };
  }

  return {
    value: {
      houseName,
      location,
      address,
      description,
      category,
      price,
      maxGuests,
      bedrooms,
      bathrooms,
      amenities,
      houseRules,
      checkInInfo,
      checkOutInfo,
      listingStatus,
    },
  };
};

const normalizeImageOrder = (submittedOrder, existingImages, explicitlySubmitted = false) => {
  const allowed = new Set(existingImages);
  if (submittedOrder === undefined) return explicitlySubmitted ? [] : existingImages;
  const submitted = Array.isArray(submittedOrder) ? submittedOrder : [submittedOrder];
  const selected = submitted.filter((url) => allowed.has(url));
  return [...new Set(selected)];
};

module.exports = {
  MAX_IMAGES,
  PROPERTY_CATEGORIES,
  normalizeImageOrder,
  parsePropertyInput,
};
