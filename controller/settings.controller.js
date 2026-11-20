import httpStatus from "http-status";
import catchAsync from "../utils/catchAsync.js";
import AppError from "../errors/AppError.js";
import sendResponse from "../utils/sendResponse.js";
import Setting from "../model/setting.model.js";
import { getStoreSettings } from "../utils/settings.js";

const NUMBER_FIELDS = [
  "deliveryInsideDhaka",
  "deliveryOutsideDhaka",
  "freeDeliveryMin",
  "lowStockThreshold",
];
const TEXT_FIELDS = ["storeName", "phone", "email", "address"];

// public: only what the storefront may show
export const getPublicSettings = catchAsync(async (req, res) => {
  const s = await getStoreSettings();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Settings fetched",
    data: {
      storeName: s.storeName,
      phone: s.phone,
      email: s.email,
      address: s.address,
      deliveryInsideDhaka: s.deliveryInsideDhaka,
      deliveryOutsideDhaka: s.deliveryOutsideDhaka,
      freeDeliveryMin: s.freeDeliveryMin,
    },
  });
});

export const getSettings = catchAsync(async (req, res) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Settings fetched",
    data: await getStoreSettings(),
  });
});

export const updateSettings = catchAsync(async (req, res) => {
  const update = {};

  for (const f of NUMBER_FIELDS) {
    if (req.body[f] === undefined) continue;
    const n = Number(req.body[f]);
    if (Number.isNaN(n) || n < 0) {
      throw new AppError(httpStatus.BAD_REQUEST, `Invalid ${f}`);
    }
    update[f] = Math.round(n);
  }

  for (const f of TEXT_FIELDS) {
    if (req.body[f] !== undefined) update[f] = String(req.body[f]).trim();
  }

  await Setting.findOneAndUpdate(
    { key: "store" },
    { $set: update },
    { upsert: true, new: true }
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Settings saved",
    data: await getStoreSettings(),
  });
});
