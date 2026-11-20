import "dotenv/config";
import mongoose from "mongoose";
import User from "../model/user.model.js";

/**
 * Make yourself an admin.
 *
 *   npm run make-admin -- you@email.com                     -> promote an existing account
 *   npm run make-admin -- you@email.com "Pass@123" "Your Name" 01712345678
 *                                                            -> create a new admin (or reset password)
 */
const [emailArg, passwordArg, nameArg, phoneArg] = process.argv.slice(2);

if (!emailArg) {
  console.log('Usage: npm run make-admin -- <email> [password] [name] [phone]');
  process.exit(1);
}

await mongoose.connect(process.env.MONGO_DB_URL);

const email = emailArg.toLowerCase().trim();
let user = await User.findOne({ email }).select("+password");

if (!user) {
  if (!passwordArg || passwordArg.length < 6) {
    console.log("No account with this email yet. Pass a password (6+ characters) to create it:");
    console.log('  npm run make-admin -- you@email.com "YourPassword" "Your Name" 01712345678');
    await mongoose.disconnect();
    process.exit(1);
  }

  user = new User({
    name: nameArg || "Shop Admin",
    email,
    password: passwordArg,
    phoneNumber: phoneArg || "01700000000",
  });
  console.log(`Creating admin ${email}`);
} else {
  console.log(`Promoting existing account ${email}`);
  if (passwordArg) user.password = passwordArg;
  if (nameArg) user.name = nameArg;
  if (phoneArg) user.phoneNumber = phoneArg;
}

user.role = "admin";
user.isEmailVerified = true;
user.isBlocked = false;
await user.save();

console.log(`Done. ${email} is now an admin. Sign in at /login, then open /admin`);
await mongoose.disconnect();
