// External Module
const express = require("express");
const storeRouter = express.Router();

// Local Module
const storeController = require("../controller/storeController");
const bookingController = require("../controller/bookingController");
const authRouter = require("./authRouter");

// ✅ Home routes
storeRouter.use(authRouter);
storeRouter.get("/", storeController.getIndex);
storeRouter.get("/homes", storeController.getHomes);
storeRouter.get("/homes/:homeId", storeController.getHomeDetails);

// ✅ Booking
storeRouter.get("/bookings", bookingController.getBookings);
storeRouter.post("/bookings", bookingController.postCreateBooking);
storeRouter.post("/bookings/:bookingId/cancel", bookingController.postCancelBooking);
storeRouter.get("/homes/:homeId/reserve", bookingController.getReserve);

// ✅ Favourites (PROPER STRUCTURE)

// Show favourites page
storeRouter.get("/favourites", storeController.getFavouriteList);

storeRouter.post("/favourites/toggle", storeController.postToggleFavourite);
storeRouter.post("/favourites/add", storeController.postAddToFavourite);

// Remove from favourites
storeRouter.post("/favourites/remove/:homeId", storeController.postRemoveFromFavourite);

module.exports = storeRouter;