const test = require("node:test");
const assert = require("node:assert/strict");
const { getHomeImages, normalizeImageUrl, withHomeCoverImage } = require("../utils/homeImages");

test("prefers stored Cloudinary assets and deduplicates images already in the gallery", () => {
  const home = {
    photoUrl: "https://res.cloudinary.com/staysphere/image/upload/cover.jpg",
    photos: [
      "https://res.cloudinary.com/staysphere/image/upload/cover.jpg",
      "https://res.cloudinary.com/staysphere/image/upload/gallery.jpg",
    ],
    cloudinaryAssets: [
      { url: "https://res.cloudinary.com/staysphere/image/upload/cover.jpg" },
      { url: "https://res.cloudinary.com/staysphere/image/upload/gallery.jpg" },
    ],
  };

  assert.deepEqual(getHomeImages(home), [
    "https://res.cloudinary.com/staysphere/image/upload/cover.jpg",
    "https://res.cloudinary.com/staysphere/image/upload/gallery.jpg",
  ]);
  assert.equal(withHomeCoverImage(home).coverImageUrl, getHomeImages(home)[0]);
});

test("keeps the existing local cover path and safely ignores invalid image sources", () => {
  assert.deepEqual(getHomeImages({ photoUrl: "/images/image3.png" }), ["/images/image3.png"]);
  assert.equal(normalizeImageUrl("javascript:alert(1)"), null);
  assert.equal(normalizeImageUrl("//example.test/image.png"), null);
  assert.equal(normalizeImageUrl("https://user:password@example.test/image.png"), null);
  assert.deepEqual(getHomeImages({ photoUrl: "", photos: [] }), []);
});
