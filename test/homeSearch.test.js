const test = require("node:test");
const assert = require("node:assert/strict");
const { destinations, getSuggestions } = require("../public/indiaDestinations");
const {
  buildHomeSearchPipeline,
  buildMongoFilter,
  clampSearchPage,
  parseHomeSearch,
} = require("../utils/homeSearch");

test("suggests Indian destinations using partial case-insensitive matching", () => {
  assert.ok(destinations.includes("Delhi"));
  assert.ok(destinations.includes("Guwahati"));
  assert.equal(destinations.filter((destination) => destination === "Jaipur").length, 1);
  assert.deepEqual(getSuggestions("DEL"), ["Delhi"]);
  assert.deepEqual(getSuggestions("pur"), ["Jaipur", "Udaipur", "Jodhpur", "Puri"]);
  assert.deepEqual(getSuggestions("unlisted-city"), []);
  assert.equal(parseHomeSearch({ q: "An unlisted city" }).term, "An unlisted city");
});

test("parses and normalizes supported home search filters", () => {
  const search = parseHomeSearch({
    q: "  jaipur ",
    category: "Villa",
    guests: "3",
    minPrice: "1000",
    maxPrice: "5000",
    sort: "price-asc",
  });

  assert.deepEqual(search, {
    q: "jaipur",
    term: "jaipur",
    category: "Villa",
    guests: 3,
    minPrice: 1000,
    maxPrice: 5000,
    sort: "price-asc",
    page: 1,
    checkIn: "",
    checkOut: "",
    checkInDate: null,
    checkOutDate: null,
  });
});

test("rejects invalid filters instead of silently broadening the search", () => {
  assert.match(parseHomeSearch({ minPrice: "500", maxPrice: "100" }).error, /cannot exceed/);
  assert.match(parseHomeSearch({ guests: "1.5" }).error, /guest count/i);
  assert.match(parseHomeSearch({ category: "x".repeat(61) }).error, /property type/i);
  assert.match(parseHomeSearch({ q: "a".repeat(101) }).error, /100 characters/i);
});

test("clamps out-of-range pages while retaining page one for empty result sets", () => {
  assert.equal(clampSearchPage(5, 25), 3);
  assert.equal(clampSearchPage(5, 0), 1);
});

test("keeps legacy missing-capacity records eligible for searches up to two guests", () => {
  const search = parseHomeSearch({ guests: "2" });
  assert.deepEqual(buildMongoFilter(search), {
    $and: [
      { $or: [{ listingStatus: { $exists: false } }, { listingStatus: "PUBLISHED" }] },
      { _searchGuests: { $gte: 2 } },
    ],
  });
});

test("builds a case-insensitive partial query across title, location, city and address", () => {
  const search = parseHomeSearch({
    q: "jaipur",
    category: "Villa",
    guests: "2",
    minPrice: "1000",
    maxPrice: "5000",
    sort: "price-desc",
  });
  const pipeline = buildHomeSearchPipeline(search, { limit: 12 });
  const serializedPipeline = JSON.stringify(pipeline);

  assert.equal(pipeline.some((stage) => stage.$search), false);
  assert.deepEqual(pipeline[1], {
    $match: {
      $and: [
        { $or: [{ listingStatus: { $exists: false } }, { listingStatus: "PUBLISHED" }] },
        { $or: [
          { houseName: { $regex: "jaipur", $options: "i" } },
          { title: { $regex: "jaipur", $options: "i" } },
          { location: { $regex: "jaipur", $options: "i" } },
          { city: { $regex: "jaipur", $options: "i" } },
          { cityName: { $regex: "jaipur", $options: "i" } },
          { address: { $regex: "jaipur", $options: "i" } },
          { addressLine: { $regex: "jaipur", $options: "i" } },
          { streetAddress: { $regex: "jaipur", $options: "i" } },
        ] },
        { _searchCategory: "Villa" },
        { _searchGuests: { $gte: 2 } },
        { _searchPrice: { $gte: 1000, $lte: 5000 } },
      ],
    },
  });
  assert.deepEqual(pipeline[2], { $sort: { _searchPrice: -1, _id: 1 } });
  assert.deepEqual(pipeline[3], { $limit: 12 });
  assert.equal(serializedPipeline.includes('"$options":"i"'), true);
  assert.equal(serializedPipeline.includes('"to":"double"'), true);
});

test("uses requested page when building the search pipeline and checks confirmed booking overlap", () => {
  const search = parseHomeSearch({
    checkIn: "2030-01-10",
    checkOut: "2030-01-12",
    page: "2",
  });
  const pipeline = buildHomeSearchPipeline(search, { limit: 12, skip: 12 });

  assert.deepEqual(pipeline.find((stage) => stage.$lookup)?.$lookup.pipeline[0].$match.$expr.$and, [
    { $eq: ["$homeId", "$$homeId"] },
    { $eq: ["$status", "confirmed"] },
    { $lt: ["$checkIn", search.checkOutDate] },
    { $gt: ["$checkOut", search.checkInDate] },
  ]);
  assert.deepEqual(
    pipeline.filter((stage) => stage.$lookup).map((stage) => stage.$lookup.from),
    ["bookings", "bookingnights"],
  );
  const nightLookup = pipeline.find((stage) => stage.$lookup?.from === "bookingnights");
  assert.deepEqual(nightLookup.$lookup.pipeline[0].$match.$expr.$and, [
    { $eq: ["$homeId", "$$homeId"] },
    { $gte: ["$date", search.checkInDate] },
    { $lt: ["$date", search.checkOutDate] },
  ]);
  assert.deepEqual(pipeline.slice(-4, -2), [{ $sort: { createdAt: -1, _id: -1 } }, { $skip: 12 }]);
  assert.deepEqual(pipeline[pipeline.length - 2], { $limit: 12 });
});

test("supports filter-only searches and supplies backward-compatible field defaults", () => {
  const search = parseHomeSearch({ category: "Home", guests: "2" });
  const pipeline = buildHomeSearchPipeline(search);

  assert.equal(pipeline.some((stage) => stage.$search), false);
  assert.deepEqual(pipeline[0].$set._searchCategory, { $ifNull: ["$category", "Home"] });
  assert.deepEqual(pipeline[1].$match.$and[0], {
    $or: [{ listingStatus: { $exists: false } }, { listingStatus: "PUBLISHED" }],
  });

  test("accepts a custom property category and supports newest-first sorting", () => {
    const search = parseHomeSearch({ category: "Beach Lodge", sort: "newest" });
    assert.equal(search.category, "Beach Lodge");
    assert.deepEqual(buildHomeSearchPipeline(search)[2], { $sort: { createdAt: -1, _id: -1 } });
  });
  assert.deepEqual(pipeline[0].$set._searchPrice, {
    $convert: { input: "$price", to: "double", onError: null, onNull: null },
  });
  assert.deepEqual(pipeline[0].$set._searchGuests.$convert.input, {
    $ifNull: ["$maxGuests", 2],
  });
});
