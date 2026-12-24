const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_STAY_NIGHTS = 365;

exports.parseDateInput = (value) => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
};

exports.getNights = (checkIn, checkOut) => {
  const difference = checkOut.getTime() - checkIn.getTime();
  const nights = difference / DAY_MS;
  return Number.isInteger(nights) && nights > 0 ? nights : 0;
};

exports.isGuestCountValid = (guests, capacity) => (
  Number.isInteger(guests) && guests >= 1 && guests <= capacity
);

exports.MAX_STAY_NIGHTS = MAX_STAY_NIGHTS;
