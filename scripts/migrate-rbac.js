require("dotenv").config({ quiet: true });
const mongoose = require("mongoose");
const User = require("../Models/user");
const Home = require("../Models/home");

const apply = process.argv.includes("--apply");

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);
  const users = await User.find({}).select("_id fullName email role accountStatus").lean();
  const ownedIds = await Home.distinct("ownerId", { ownerId: { $ne: null } });
  const ownedSet = new Set(ownedIds.filter(Boolean).map((id) => id.toString()));
  let roleChanges = 0;
  let statusChanges = 0;
  for (const user of users) {
    const inferredRole = ownedSet.has(user._id.toString()) ? "HOST" : "USER";
    if (!user.role) roleChanges += 1;
    if (!user.accountStatus) statusChanges += 1;
    if (apply && (!user.role || !user.accountStatus)) {
      await User.updateOne(
        { _id: user._id },
        { $set: {
          role: user.role || inferredRole,
          accountStatus: user.accountStatus || "ACTIVE",
        } },
      );
    } else if (!apply && (!user.role || !user.accountStatus)) {
      console.log(JSON.stringify({ email: user.email, inferredRole, accountStatus: "ACTIVE" }));
    }
  }
  console.log(JSON.stringify({
    mode: apply ? "applied" : "dry-run",
    usersInspected: users.length,
    missingRoles: roleChanges,
    missingStatuses: statusChanges,
  }));
  await mongoose.disconnect();
}

main().catch((error) => {
  console.error("RBAC migration failed:", error.message);
  process.exitCode = 1;
});
