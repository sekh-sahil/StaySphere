const test = require("node:test");
const assert = require("node:assert/strict");
const {
  normalizeImageOrder,
  parsePropertyInput,
} = require("../utils/adminPropertyInput");

const validInput = {
  houseName: "Sea View Apartment",
  location: "Goa",
  address: "A verified address in Goa",
  description: "A property description with facilities and nearby attractions.",
  category: "Apartment",
  price: "3500",
  maxGuests: "4",
  bedrooms: "2",
  bathrooms: "2",
  amenities: "Wi-Fi, Kitchen\nAir conditioning",
  houseRules: "No smoking indoors.",
  checkInInfo: "After 3 PM",
  checkOutInfo: "Before 11 AM",
  listingStatus: "PUBLISHED",
};

test("validates and allowlists property form fields without accepting owner or rating input", () => {
  const parsed = parsePropertyInput({
    ...validInput,
    ownerId: "attacker-controlled",
    rating: "5",
  });
  assert.equal(parsed.error, undefined);
  assert.equal(parsed.value.listingStatus, "PUBLISHED");
  assert.equal(parsed.value.price, 3500);
  assert.deepEqual(parsed.value.amenities, ["Wi-Fi", "Kitchen", "Air conditioning"]);
  assert.equal(Object.hasOwn(parsed.value, "ownerId"), false);
  assert.equal(Object.hasOwn(parsed.value, "rating"), false);
});

test("rejects incomplete or invalid property fields and accepts bounded custom categories", () => {
  assert.ok(parsePropertyInput({ ...validInput, address: "" }).error);
  assert.ok(parsePropertyInput({ ...validInput, price: "-1" }).error);
  assert.ok(parsePropertyInput({ ...validInput, maxGuests: "51" }).error);
  assert.ok(parsePropertyInput({ ...validInput, bedrooms: "2.5" }).error);
  assert.ok(parsePropertyInput({ ...validInput, bathrooms: "1.25" }).error);
  assert.ok(parsePropertyInput({ ...validInput, listingStatus: "REMOVED" }).error);
  assert.equal(parsePropertyInput({ ...validInput, category: "Other", customCategory: "Treehouse" }).value.category, "Treehouse");
});

test("image order preserves current images unless explicitly reordered or removed", () => {
  const current = ["cover.jpg", "room.jpg", "deck.jpg"];
  assert.deepEqual(normalizeImageOrder(undefined, current), current);
  assert.deepEqual(normalizeImageOrder(undefined, current, true), []);
  assert.deepEqual(normalizeImageOrder(["deck.jpg", "unknown.jpg", "cover.jpg"], current), ["deck.jpg", "cover.jpg"]);
  assert.deepEqual(normalizeImageOrder("room.jpg", current), ["room.jpg"]);
});
