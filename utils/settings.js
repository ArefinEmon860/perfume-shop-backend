import Setting from "../model/setting.model.js";

export const SETTING_FIELDS = [
  "deliveryInsideDhaka",
  "deliveryOutsideDhaka",
  "freeDeliveryMin",
  "lowStockThreshold",
  "storeName",
  "phone",
  "email",
  "address",
];

export const defaultSettings = () => ({
  deliveryInsideDhaka: Number(process.env.DELIVERY_INSIDE_DHAKA ?? 70),
  deliveryOutsideDhaka: Number(process.env.DELIVERY_OUTSIDE_DHAKA ?? 130),
  freeDeliveryMin: Number(process.env.FREE_DELIVERY_MIN ?? 5000),
  lowStockThreshold: 5,
  storeName: "Perfume Shop Bangladesh",
  phone: "",
  email: "",
  address: "",
});

// DB values win, .env values are the fallback
export const getStoreSettings = async () => {
  const doc = await Setting.findOne({ key: "store" }).lean();
  const out = defaultSettings();
  if (doc) {
    for (const f of SETTING_FIELDS) {
      if (doc[f] !== undefined && doc[f] !== null) out[f] = doc[f];
    }
  }
  return out;
};
