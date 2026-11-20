import mongoose from "mongoose";
import httpStatus from "http-status";
import catchAsync from "../utils/catchAsync.js";
import AppError from "../errors/AppError.js";
import sendResponse from "../utils/sendResponse.js";
import Review from "../model/review.model.js";
import Product from "../model/product.model.js";
import { escapeRegex } from "../utils/commonMethod.js";

const recalcProductRating = async (productId) => {
  const [stats] = await Review.aggregate([
    { $match: { productId: new mongoose.Types.ObjectId(productId) } },
    {
      $group: {
        _id: "$productId",
        avg: { $avg: "$rating" },
        count: { $sum: 1 },
      },
    },
  ]);

  await Product.findByIdAndUpdate(productId, {
    ratingAvg: stats ? Number(stats.avg.toFixed(1)) : 0,
    ratingCount: stats ? stats.count : 0,
  });
};

/**
 * ✅ CREATE REVIEW
 */
export const createReview = catchAsync(async (req, res) => {
  const { productId, rating, reviewText } = req.body;
  const reviewerId = req.user._id;

  if (!productId || rating === undefined || !reviewText?.trim()) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "productId, rating and reviewText are required"
    );
  }

  if (!mongoose.Types.ObjectId.isValid(productId)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid productId");
  }

  const numericRating = Number(rating);
  if (!Number.isInteger(numericRating) || numericRating < 1 || numericRating > 5) {
    throw new AppError(httpStatus.BAD_REQUEST, "Rating must be 1-5");
  }

  const product = await Product.exists({ _id: productId });
  if (!product) {
    throw new AppError(httpStatus.NOT_FOUND, "Product not found");
  }

  const already = await Review.exists({ productId, reviewerId });
  if (already) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "You have already reviewed this product"
    );
  }

  const review = await Review.create({
    productId,
    reviewerId,
    rating: numericRating,
    reviewText: reviewText.trim(),
  });

  await recalcProductRating(productId);

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Review created successfully",
    data: review,
  });
});

/**
 * ✅ GET REVIEWS OF A PRODUCT
 */
export const getProductReviews = catchAsync(async (req, res) => {
  const { productId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(productId)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid productId");
  }

  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);

  const [reviews, total, breakdown] = await Promise.all([
    Review.find({ productId })
      .populate("reviewerId", "name")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Review.countDocuments({ productId }),
    Review.aggregate([
      { $match: { productId: new mongoose.Types.ObjectId(productId) } },
      { $group: { _id: "$rating", count: { $sum: 1 } } },
    ]),
  ]);

  const ratingBreakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  breakdown.forEach((b) => {
    ratingBreakdown[b._id] = b.count;
  });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Reviews fetched successfully",
    data: {
      ratingBreakdown,
      reviews: reviews.map((r) => ({
        reviewId: r._id,
        reviewerName: r.reviewerId?.name || "Customer",
        reviewerId: r.reviewerId?._id,
        rating: r.rating,
        reviewText: r.reviewText,
        createdAt: r.createdAt,
      })),
    },
    meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
  });
});

/**
 * ✅ DELETE REVIEW (owner or admin)
 */
export const deleteReview = catchAsync(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid review id");
  }

  const review = await Review.findById(id);

  if (!review) {
    throw new AppError(httpStatus.NOT_FOUND, "Review not found");
  }

  const isOwner = review.reviewerId.toString() === req.user._id.toString();
  if (!isOwner && req.user.role !== "admin") {
    throw new AppError(httpStatus.FORBIDDEN, "Not authorized");
  }

  await Review.findByIdAndDelete(id);
  await recalcProductRating(review.productId);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Review deleted",
    data: null,
  });
});

/**
 * ✅ ADMIN: ALL REVIEWS (moderation)
 */
export const getAllReviews = catchAsync(async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const filter = {};

  const rating = Number(req.query.rating);
  if (Number.isInteger(rating) && rating >= 1 && rating <= 5) filter.rating = rating;

  if (req.query.q?.trim()) {
    filter.reviewText = new RegExp(escapeRegex(req.query.q.trim()), "i");
  }

  if (req.query.productId && mongoose.Types.ObjectId.isValid(req.query.productId)) {
    filter.productId = req.query.productId;
  }

  const [reviews, total] = await Promise.all([
    Review.find(filter)
      .populate("productId", "name slug brandName images theme fragranceType")
      .populate("reviewerId", "name email")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Review.countDocuments(filter),
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Reviews fetched successfully",
    data: reviews,
    meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
  });
});
