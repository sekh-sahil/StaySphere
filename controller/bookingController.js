const mongoose = require("mongoose");
const Booking = require("../Models/booking");
const BookingNight = require("../Models/bookingNight");
const Home = require("../Models/home");
const { parseDateInput, getNights, isGuestCountValid, MAX_STAY_NIGHTS } = require("../utils/bookingRules");
const { PUBLIC_HOME_FILTER } = require("../utils/homeVisibility");
const { withHomeCoverImage } = require("../utils/homeImages");

const todayUtc = () => {
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  return today;
};

exports.getReserve = async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.homeId)) return res.redirect("/homes");
    const home = await Home.findOne({ $and: [{ _id: req.params.homeId }, PUBLIC_HOME_FILTER] }).lean();
    if (!home) return res.redirect("/homes");
    res.render("store/reserve", {
      home: withHomeCoverImage(home),
      minDate: todayUtc().toISOString().slice(0, 10),
      maxStayNights: MAX_STAY_NIGHTS,
      pageTitle: `Book ${home.houseName}`,
      currentPage: "homes",
    });
  } catch (error) {
    next(error);
  }
};

exports.postCreateBooking = async (req, res, next) => {
  const body = req.body || {};
  if (!mongoose.isValidObjectId(body.homeId)) {
    req.session.flashMessage = "Choose a valid home to reserve.";
    return res.redirect("/homes");
  }
  const checkIn = parseDateInput(body.checkIn);
  const checkOut = parseDateInput(body.checkOut);
  const guests = Number(body.guests);
  const nights = checkIn && checkOut ? getNights(checkIn, checkOut) : 0;
  if (!checkIn || !checkOut || checkIn < todayUtc() || nights < 1 || nights > MAX_STAY_NIGHTS) {
    req.session.flashMessage = `Choose valid dates for a stay of 1–${MAX_STAY_NIGHTS} nights, starting today or later.`;
    return res.redirect(body.homeId && mongoose.isValidObjectId(body.homeId)
      ? `/homes/${body.homeId}/reserve`
      : "/homes");
  }

  try {
    const home = await Home.findOne({ $and: [{ _id: body.homeId }, PUBLIC_HOME_FILTER] }).lean();
    if (!home) {
      req.session.flashMessage = "That home is no longer available.";
      return res.redirect("/homes");
    }
    const capacity = Number.isInteger(home.maxGuests) && home.maxGuests > 0 ? home.maxGuests : 2;
    if (!isGuestCountValid(guests, capacity)) {
      req.session.flashMessage = `Choose between 1 and ${capacity} guests for this home.`;
      return res.redirect(`/homes/${home._id}/reserve`);
    }
    const conflict = await Booking.exists({
      homeId: home._id,
      status: "confirmed",
      checkIn: { $lt: checkOut },
      checkOut: { $gt: checkIn },
    });
    if (conflict) {
      req.session.flashMessage = "Those dates overlap an existing reservation. Please choose another date range.";
      return res.redirect(`/homes/${home._id}/reserve`);
    }

    const bookingId = new mongoose.Types.ObjectId();
    const nightsToLock = Array.from({ length: nights }, (_, index) => ({
      homeId: home._id,
      date: new Date(checkIn.getTime() + index * 24 * 60 * 60 * 1000),
      bookingId,
    }));
    try {
      await BookingNight.insertMany(nightsToLock, { ordered: true });
    } catch (error) {
      await BookingNight.deleteMany({ bookingId });
      const duplicateSlot = error.code === 11000
        || (error.writeErrors && error.writeErrors.some(writeError => writeError.code === 11000));
      if (duplicateSlot) {
        req.session.flashMessage = "Those dates were just reserved by someone else. Please choose another date range.";
        return res.redirect(`/homes/${home._id}/reserve`);
      }
      throw error;
    }

    try {
      await Booking.create({
        _id: bookingId,
        homeId: home._id,
        userId: req.session.user ? req.session.user.id : null,
        ownerKey: req.session.ownerKey,
        homeSnapshot: {
          houseName: home.houseName,
          location: home.location,
          photoUrl: home.photoUrl,
        },
        checkIn,
        checkOut,
        guests,
        nights,
        totalPrice: nights * home.price,
        status: "confirmed",
        paymentStatus: "demo",
      });
    } catch (error) {
      await BookingNight.deleteMany({ bookingId });
      throw error;
    }
    req.session.flashMessage = "Reservation confirmed — this is a demo booking. No payment was collected.";
    res.redirect("/bookings");
  } catch (error) {
    next(error);
  }
};

exports.getBookings = async (req, res, next) => {
  try {
    const bookings = await Booking.find({ ownerKey: req.session.ownerKey }).sort({ createdAt: -1 }).lean();
    res.render("store/bookings", {
      bookings,
      pageTitle: "Your trips",
      currentPage: "bookings",
    });
  } catch (error) {
    next(error);
  }
};

exports.postCancelBooking = async (req, res, next) => {
  if (!mongoose.isValidObjectId(req.params.bookingId)) {
    req.session.flashMessage = "That reservation could not be found.";
    return res.redirect("/bookings");
  }
  try {
    const booking = await Booking.findOne({
      _id: req.params.bookingId,
      ownerKey: req.session.ownerKey,
      status: "confirmed",
    });
    if (!booking) {
      req.session.flashMessage = "That reservation is not available to cancel.";
      return res.redirect("/bookings");
    }
    const cancellationDeadline = booking.checkIn.getTime() - 48 * 60 * 60 * 1000;
    if (Date.now() > cancellationDeadline) {
      req.session.flashMessage = "Reservations can be cancelled up to 48 hours before check-in.";
      return res.redirect("/bookings");
    }
    booking.status = "cancelled";
    await booking.save();
    await BookingNight.deleteMany({ bookingId: booking._id });
    req.session.flashMessage = "Your reservation was cancelled.";
    res.redirect("/bookings");
  } catch (error) {
    next(error);
  }
};
