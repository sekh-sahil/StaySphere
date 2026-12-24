const path = require('path');
const express = require('express');
const session = require('express-session');
const helmet = require('helmet');
const crypto = require('crypto');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const storeRouter = require('./routers/storeRouter');
const homeSearchRouter = require('./routers/homeSearchRouter');
const hostRouter = require('./routers/hostRouter');
const rootDir = require('./utils/pathUtil');
const errorController = require('./controller/error');
const Favourite = require('./Models/favourites');
const Home = require('./Models/home');
const User = require('./Models/user');
const Booking = require('./Models/booking');
const BookingNight = require('./Models/bookingNight');
const MongoSessionStore = require('./utils/MongoSessionStore');
const mongoose = require('mongoose');
const { requirePermission } = require('./utils/auth');
const listingImageUpload = require('./utils/listingImageUpload');
const adminRouter = require('./routers/adminRouter');
const AdminAudit = require('./Models/adminAudit');

const app = express();
const PORT = Number(process.env.PORT || 5000);
const DB_PATH = typeof process.env.MONGODB_URI === 'string'
  ? process.env.MONGODB_URI.trim()
  : '';
const SESSION_SECRET = process.env.SESSION_SECRET || '';

if (!DB_PATH) {
  throw new Error('MONGODB_URI is required. Add it to the project-root .env file or the deployment environment.');
}
if (!SESSION_SECRET) {
  throw new Error('SESSION_SECRET is required. Add it to the project-root .env file or the deployment environment.');
}
if (SESSION_SECRET.length < 32) {
  throw new Error('SESSION_SECRET must contain at least 32 characters.');
}
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error('PORT must be a whole number between 1 and 65535.');
}

app.set('view engine', 'ejs');
app.set('views', path.join(rootDir, 'views'));
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      formAction: ["'self'"],
      frameAncestors: ["'self'"],
      imgSrc: ["'self'", 'https:', 'data:'],
      objectSrc: ["'none'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", 'https://fonts.googleapis.com'],
      upgradeInsecureRequests: process.env.NODE_ENV === 'production' ? [] : null,
    },
  },
}));

app.use((req, res, next) => {
  res.locals.favoriteCount = 0;
  res.locals.currentUser = null;
  res.locals.csrfToken = '';
  res.locals.flashMessage = null;
  next();
});
app.use(express.urlencoded({ extended: true, limit: '20kb' }));
app.use(express.json({ limit: '20kb' }));
app.use(express.static(path.join(rootDir, 'public')));
app.get('/health', (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res.status(connected ? 200 : 503).json({
    status: connected ? 'ok' : 'unavailable',
    database: connected ? 'connected' : 'disconnected',
  });
});
app.use(session({
  name: 'stay.session',
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: new MongoSessionStore(mongoose),
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 24 * 14,
  },
}));
app.use(homeSearchRouter);
app.post(
  '/host/add-home',
  requirePermission('properties.manage'),
  listingImageUpload('/host/add-home'),
  (req, res, next) => next(),
);
app.post(
  '/host/edit-home',
  requirePermission('properties.manage'),
  listingImageUpload('/host/host-home-list'),
  (req, res, next) => next(),
);
app.post(
  '/admin/properties',
  requirePermission('properties.manage'),
  listingImageUpload('/admin/properties/new'),
  (req, res, next) => next(),
);
app.post(
  '/admin/properties/:homeId/edit',
  requirePermission('properties.manage'),
  listingImageUpload('/admin/properties'),
  (req, res, next) => next(),
);
app.use((req, res, next) => {
  if (req.method !== 'POST') return next();
  const expected = req.session.csrfToken;
  const provided = req.get('x-csrf-token') || (req.body && req.body._csrf);
  const valid = typeof expected === 'string'
    && typeof provided === 'string'
    && expected.length === provided.length
    && crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
  if (valid) return next();
  if (req.is('application/json')) {
    return res.status(403).json({ error: 'Your session expired. Refresh and try again.' });
  }
  return res.status(403).send('Your session expired. Refresh the page and try again.');
});
app.use((req, res, next) => {
  const uploadError = req.listingImageUploadError;
  if (!uploadError) return next();
  req.session.flashMessage = uploadError.message;
  const adminEditMatch = req.path.match(/^\/admin\/properties\/([^/]+)\/edit$/);
  const redirectPath = req.path === '/host/edit-home' && req.body && req.body.id
    ? `/host/edit-home/${encodeURIComponent(req.body.id)}`
    : adminEditMatch
      ? `/admin/properties/${encodeURIComponent(adminEditMatch[1])}/edit`
      : uploadError.redirectPath;
  return res.redirect(redirectPath);
});
app.use(async (req, res, next) => {
  try {
    res.locals.currentUser = req.session.user || null;
    res.locals.csrfToken = req.session.csrfToken || (req.session.csrfToken = crypto.randomBytes(24).toString('hex'));
    res.locals.flashMessage = req.session.flashMessage || null;
    delete req.session.flashMessage;
    res.locals.favoriteCount = 0;
    if (!req.session.ownerKey) {
      req.session.ownerKey = `session:${new mongoose.Types.ObjectId().toString()}`;
    }
    res.locals.favoriteCount = await Favourite.countDocuments({
      ownerKey: req.session.ownerKey,
    });
    if (req.session.user) {
      const liveUser = await User.findById(req.session.user.id).select("role accountStatus").lean();
      if (!liveUser) {
        delete req.session.user;
      } else if (liveUser.accountStatus === "BLOCKED") {
        req.session.destroy(() => {});
      } else {
        req.session.user.role = liveUser.role || "USER";
        req.session.user.accountStatus = liveUser.accountStatus || "ACTIVE";
        res.locals.currentUser = req.session.user;
      }
    }
    next();
  } catch (error) {
    next(error);
  }
});

app.use('/', storeRouter);
app.use('/host', hostRouter);
app.use('/admin', adminRouter);

app.use(errorController.error);
app.use(errorController.handleError);

if (require.main === module) {
  mongoose.connect(DB_PATH)
    .then(async () => {
      await mongoose.connection.db.collection('sessions').createIndex(
        { expires: 1 },
        { expireAfterSeconds: 0 },
      );
      await Promise.all([
        Favourite.init(),
        Home.init(),
        User.init(),
        Booking.init(),
        BookingNight.init(),
        AdminAudit.init(),
      ]);
    })
    .then(() => {
      app.listen(PORT, () => {
        console.log(`Server running on port http://localhost:${PORT}`);
      });
    })
    .catch((error) => {
      console.error('MongoDB connection failed:', error.message);
      process.exitCode = 1;
    });
}

module.exports = app;