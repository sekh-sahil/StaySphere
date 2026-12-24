(function (root) {
  const destinations = Object.freeze([
    "Delhi",
    "Jaipur",
    "Udaipur",
    "Jodhpur",
    "Agra",
    "Manali",
    "Shimla",
    "Chandigarh",
    "Amritsar",
    "Dehradun",
    "Rishikesh",
    "Varanasi",
    "Lucknow",
    "Hyderabad",
    "Bengaluru",
    "Chennai",
    "Kochi",
    "Munnar",
    "Ooty",
    "Mysuru",
    "Coorg",
    "Visakhapatnam",
    "Vijayawada",
    "Guntur",
    "Tirupati",
    "Pondicherry",
    "Mumbai",
    "Pune",
    "Goa",
    "Lonavala",
    "Nashik",
    "Ahmedabad",
    "Surat",
    "Vadodara",
    "Kolkata",
    "Darjeeling",
    "Gangtok",
    "Shillong",
    "Guwahati",
    "Bhubaneswar",
    "Puri",
    "Patna",
    "Ranchi",
  ]);

  const getSuggestions = (query, limit = 8) => {
    if (typeof query !== "string") return [];
    const normalizedQuery = query.trim().toLocaleLowerCase("en-IN");
    if (!normalizedQuery) return [];
    const resultLimit = Number.isInteger(limit) && limit > 0 ? limit : 8;
    return destinations
      .filter((destination) => destination.toLocaleLowerCase("en-IN").includes(normalizedQuery))
      .slice(0, resultLimit);
  };

  const api = Object.freeze({ destinations, getSuggestions });
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.StaySphereDestinations = api;
})(globalThis);
