import httpStatus from "http-status";
import AppError from "../errors/AppError.js";
import Coupon from "../model/coupon.model.js";

export const calcCouponDiscount = (coupon, subtotal) => {
  let discount =
    coupon.type === "percent"
      ? Math.round((subtotal * coupon.value) / 100)
      : coupon.value;

  if (coupon.type === "percent" && coupon.maxDiscount > 0) {
    discount = Math.min(discount, coupon.maxDiscount);
  }
  return Math.max(0, Math.min(Math.round(discount), subtotal));
};

/**
 * Throws a friendly AppError when the code cannot be used,
 * otherwise returns { coupon, discount }.
 */
export const validateCoupon = async (rawCode, subtotal) => {
  const code = String(rawCode || "").trim().toUpperCase();
  if (!code) throw new AppError(httpStatus.BAD_REQUEST, "Enter a coupon code");

  const coupon = await Coupon.findOne({ code });
  if (!coupon || !coupon.isActive) {
    throw new AppError(httpStatus.BAD_REQUEST, "This coupon code is not valid");
  }

  const now = new Date();
  if (coupon.startsAt && coupon.startsAt > now) {
    throw new AppError(httpStatus.BAD_REQUEST, "This coupon is not active yet");
  }
  if (coupon.expiresAt && coupon.expiresAt < now) {
    throw new AppError(httpStatus.BAD_REQUEST, "This coupon has expired");
  }
  if (coupon.usageLimit > 0 && coupon.usedCount >= coupon.usageLimit) {
    throw new AppError(httpStatus.BAD_REQUEST, "This coupon has been fully used");
  }
  if (coupon.minOrder > 0 && subtotal < coupon.minOrder) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `Spend at least ৳${coupon.minOrder.toLocaleString("en-US")} to use this coupon`
    );
  }

  const discount = calcCouponDiscount(coupon, subtotal);
  if (discount <= 0) {
    throw new AppError(httpStatus.BAD_REQUEST, "This coupon gives no discount on your cart");
  }

  return { coupon, discount };
};

// atomically take one use (respects usageLimit). Returns the coupon or null.
export const reserveCoupon = (couponId) =>
  Coupon.findOneAndUpdate(
    {
      _id: couponId,
      isActive: true,
      $or: [{ usageLimit: 0 }, { $expr: { $lt: ["$usedCount", "$usageLimit"] } }],
    },
    { $inc: { usedCount: 1 } },
    { new: true }
  );

export const adjustCouponUsage = async (code, delta) => {
  if (!code) return;
  await Coupon.updateOne(
    { code: String(code).toUpperCase(), usedCount: delta < 0 ? { $gt: 0 } : { $gte: 0 } },
    { $inc: { usedCount: delta } }
  );
};
