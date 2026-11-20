import mongoose from "mongoose";

// single document (key = "store") holding the shop settings.
// Anything left unset falls back to the .env defaults (see utils/settings.js)
const settingSchema = new mongoose.Schema(
  {
    key: { type: String, default: "store", unique: true },
    deliveryInsideDhaka: { type: Number, min: 0 },
    deliveryOutsideDhaka: { type: Number, min: 0 },
    freeDeliveryMin: { type: Number, min: 0 },
    lowStockThreshold: { type: Number, min: 0 },
    storeName: { type: String, trim: true },
    phone: { type: String, trim: true },
    email: { type: String, trim: true },
    address: { type: String, trim: true },
  },
  { timestamps: true }
);

const Setting = mongoose.model("Setting", settingSchema);

export default Setting;
