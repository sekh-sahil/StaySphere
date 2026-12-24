const normalizeImageUrl = (value) => {
  if (typeof value !== "string") return null;
  const imageUrl = value.trim();
  if (!imageUrl) return null;
  if (imageUrl.startsWith("/") && !imageUrl.startsWith("//")) return imageUrl;

  try {
    const parsedUrl = new URL(imageUrl);
    if (parsedUrl.protocol !== "https:"
        || parsedUrl.username || parsedUrl.password) {
      return null;
    }
    return imageUrl;
  } catch {
    return null;
  }
};

const getHomeImages = (home = {}) => {
  const cloudinaryImages = Array.isArray(home.cloudinaryAssets)
    ? home.cloudinaryAssets.map((asset) => asset && typeof asset === "object" ? asset.url : null)
    : [];
  const galleryImages = Array.isArray(home.photos) ? home.photos : [];
  return [...new Set(
    [home.photoUrl, ...galleryImages, ...cloudinaryImages]
      .map(normalizeImageUrl)
      .filter(Boolean),
  )];
};

const withHomeCoverImage = (home) => ({
  ...home,
  coverImageUrl: getHomeImages(home)[0] || null,
});

module.exports = { getHomeImages, normalizeImageUrl, withHomeCoverImage };
