const parseProfileInput = (input) => {
  const body = input || {};
  const fullName = String(body.fullName || "").trim();
  const email = String(body.email || "").trim().toLowerCase();
  if (!fullName
      || fullName.length > 80
      || email.length > 254
      || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return null;
  }
  return { fullName, email };
};

module.exports = { parseProfileInput };
