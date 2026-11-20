import mongoose from "mongoose";
import httpStatus from "http-status";
import catchAsync from "../utils/catchAsync.js";
import AppError from "../errors/AppError.js";
import sendResponse from "../utils/sendResponse.js";
import Coupon from "../model/coupon.model.js";
import { validateCoupon } from "../utils/coupon.js";

const parseDate = (value, field) => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) {
    throw new AppError(httpStatus.BAD_REQUEST, `Invalid ${field}`);
  }
  return d;
};

const num = (value, field, { min = 0, max } = {}) => {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (Number.isNaN(n) || n < min || (max !== undefined && n > max)) {
    throw new AppError(httpStatus.BAD_REQUEST, `Invalid ${field}`);
  }
  return n;
};

const applyCouponBody = (coupon, body) => {
  const { code, description, type, value, minOrder, maxDiscount, usageLimit, startsAt, expiresAt, isActive } = body;

  if (code !== undefined) {
    const c = String(code).trim().toUpperCase().replace(/\s+/g, "");
    if (!/^[A-Z0-9_-]{3,24}$/.test(c)) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Code must be 3-24 characters (letters, numbers, - or _)"
      );
    }
    coupon.code = c;
  }

  if (description !== undefined) coupon.description = String(description).trim();

  if (type !== undefined) {
    if (!["percent", "fixed"].includes(type)) {
      throw new AppError(httpStatus.BAD_REQUEST, "type must be percent or fixed");
    }
    coupon.type = type;
  }

  const v = num(value, "value");
  if (v !== undefined) coupon.value = v;

  const mo = num(minOrder, "minimum order");
  if (mo !== undefined) coupon.minOrder = mo;

  const md = num(maxDiscount, "max discount");
  if (md !== undefined) coupon.maxDiscount = md;

  const ul = num(usageLimit, "usage limit");
  if (ul !== undefined) coupon.usageLimit = Math.floor(ul);

  const s = parseDate(startsAt, "start date");
  if (s !== undefined) coupon.startsAt = s;

  const e = parseDate(expiresAt, "expiry date");
  if (e !== undefined) coupon.expiresAt = e;

  if (isActive !== undefined) {
    coupon.isActive = isActive === true || isActive === "true";
  }

  if (coupon.type === "percent" && (coupon.value <= 0 || coupon.value > 100)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Percent must be between 1 and 100");
  }
  if (coupon.type === "fixed" && coupon.value <= 0) {
    throw new AppError(httpStatus.BAD_REQUEST, "Discount amount must be more than 0");
  }
  if (coupon.startsAt && coupon.expiresAt && coupon.expiresAt < coupon.startsAt) {
    throw new AppError(httpStatus.BAD_REQUEST, "Expiry must be after the start date");
  }
};

/**
 * ✅ PUBLIC: check a code against a cart subtotal (used by checkout)
 */
export const validateCouponCode = catchAsync(async (req, res) => {
  const subtotal = Number(req.body.subtotal);
  if (Number.isNaN(subtotal) || subtotal < 0) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid subtotal");
  }

  const { coupon, discount } = await validateCoupon(req.body.code, subtotal);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Coupon applied",
    data: {
      code: coupon.code,
      type: coupon.type,
      value: coupon.value,
      description: coupon.description,
      discount,
    },
  });
});

/**
 * ✅ ADMIN
 */
export const getCoupons = catchAsync(async (req, res) => {
  const coupons = await Coupon.find().sort({ createdAt: -1 }).lean();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Coupons fetched successfully",
    data: coupons,
  });
});

export const createCoupon = catchAsync(async (req, res) => {
  if (!req.body.code || req.body.value === undefined) {
    throw new AppError(httpStatus.BAD_REQUEST, "code and value are required");
  }

  const coupon = new Coupon();
  applyCouponBody(coupon, req.body);
  await coupon.save();

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Coupon created successfully",
    data: coupon,
  });
});

export const updateCoupon = catchAsync(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid coupon id");
  }

  const coupon = await Coupon.findById(id);
  if (!coupon) throw new AppError(httpStatus.NOT_FOUND, "Coupon not found");

  applyCouponBody(coupon, req.body);
  await coupon.save();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Coupon updated successfully",
    data: coupon,
  });
});

export const deleteCoupon = catchAsync(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid coupon id");
  }

  const coupon = await Coupon.findByIdAndDelete(id);
  if (!coupon) throw new AppError(httpStatus.NOT_FOUND, "Coupon not found");

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Coupon deleted successfully",
    data: null,
  });
});
