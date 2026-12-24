const test = require("node:test");
const assert = require("node:assert/strict");
const { parseDateInput, getNights, isGuestCountValid } = require("../utils/bookingRules");
const BookingNight = require("../Models/bookingNight");
const Favourite = require("../Models/favourites");

test("date parser accepts real calendar dates and rejects malformed dates", () => {
  assert.equal(parseDateInput("2027-01-08").toISOString(), "2027-01-08T00:00:00.000Z");
  assert.equal(parseDateInput("2027-02-29"), null);
  assert.equal(parseDateInput("08-01-2027"), null);
});

test("night calculation requires checkout after check-in", () => {
  const checkIn = parseDateInput("2027-03-10");
  assert.equal(getNights(checkIn, parseDateInput("2027-03-13")), 3);
  assert.equal(getNights(checkIn, checkIn), 0);
  assert.equal(getNights(parseDateInput("2027-03-12"), checkIn), 0);
});

test("guest validation enforces positive integer capacity", () => {
  assert.equal(isGuestCountValid(1, 2), true);
  assert.equal(isGuestCountValid(2, 2), true);
  assert.equal(isGuestCountValid(3, 2), false);
  assert.equal(isGuestCountValid(1.5, 2), false);
  assert.equal(isGuestCountValid(0, 2), false);
});

test("booking nights have a unique home-and-date index to block overlaps", () => {
  const hasUniqueNightIndex = BookingNight.schema.indexes().some(([fields, options]) => (
    fields.homeId === 1 && fields.date === 1 && options.unique === true
  ));
  assert.equal(hasUniqueNightIndex, true);
});

test("favourites are unique per visitor and home, not globally per home", () => {
  const indexes = Favourite.schema.indexes();
  assert.equal(indexes.some(([fields, options]) => (
    fields.ownerKey === 1 && fields.houseId === 1 && options.unique === true
  )), true);
  assert.equal(indexes.some(([fields]) => (
    fields.houseId === 1 && Object.keys(fields).length === 1
  )), false);
});
