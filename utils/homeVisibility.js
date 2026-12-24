const PUBLIC_HOME_FILTER = Object.freeze({
  $or: [
    { listingStatus: { $exists: false } },
    { listingStatus: "PUBLISHED" },
  ],
});

const isPublicHome = (home) => !home || !home.listingStatus || home.listingStatus === "PUBLISHED";

module.exports = { isPublicHome, PUBLIC_HOME_FILTER };
