import mongoose from "mongoose";
import httpStatus from "http-status";
import Wishlist from "../model/wishlist.model.js";
import Product from "../model/product.model.js";
import catchAsync from "../utils/catchAsync.js";
import AppError from "../errors/AppError.js";
import sendResponse from "../utils/sendResponse.js";

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

const getOrCreate = async (userId) => {
  let wishlist = await Wishlist.findOne({ userId });
  if (!wishlist) wishlist = await Wishlist.create({ userId, products: [] });
  return wishlist;
};

/**
 * ✅ ADD / REMOVE WISHLIST
 */
export const toggleWishlist = catchAsync(async (req, res) => {
  const userId = req.user._id;
  const { productId } = req.body;

  if (!productId) {
    throw new AppError(httpStatus.BAD_REQUEST, "productId is required");
  }

  if (!isValidObjectId(productId)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid productId");
  }

  const exists = await Product.exists({ _id: productId, isActive: true });
  if (!exists) {
    throw new AppError(httpStatus.NOT_FOUND, "Product not found");
  }

  const wishlist = await getOrCreate(userId);

  const already = wishlist.products.some((id) => id.toString() === productId);
  let isAdded = false;

  if (already) {
    wishlist.products.pull(productId);
  } else {
    wishlist.products.push(productId);
    isAdded = true;
  }

  await wishlist.save();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: isAdded ? "Added to wishlist" : "Removed from wishlist",
    data: {
      isAdded,
      productIds: wishlist.products.map((id) => id.toString()),
    },
  });
});

/**
 * ✅ MERGE guest wishlist (localStorage) after login
 */
export const mergeWishlist = catchAsync(async (req, res) => {
  const { productIds = [] } = req.body;

  if (!Array.isArray(productIds)) {
    throw new AppError(httpStatus.BAD_REQUEST, "productIds must be an array");
  }

  const valid = productIds.filter(isValidObjectId);
  const found = await Product.find({ _id: { $in: valid }, isActive: true })
    .select("_id")
    .lean();

  const wishlist = await getOrCreate(req.user._id);

  for (const p of found) {
    if (!wishlist.products.some((id) => id.toString() === p._id.toString())) {
      wishlist.products.push(p._id);
    }
  }

  await wishlist.save();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Wishlist synced",
    data: { productIds: wishlist.products.map((id) => id.toString()) },
  });
});

/**
 * ✅ GET MY WISHLIST
 */
export const getMyWishlist = catchAsync(async (req, res) => {
  const wishlist = await Wishlist.findOne({ userId: req.user._id })
    .populate({
      path: "products",
      match: { isActive: true },
      select: "-description -notes -__v",
    })
    .lean();

  const products = wishlist?.products || [];

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Wishlist fetched successfully",
    data: {
      total: products.length,
      products,
      productIds: products.map((p) => p._id.toString()),
    },
  });
});
