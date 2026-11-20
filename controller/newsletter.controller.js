import httpStatus from "http-status";
import validator from "validator";
import Subscriber from "../model/subscriber.model.js";
import catchAsync from "../utils/catchAsync.js";
import AppError from "../errors/AppError.js";
import sendResponse from "../utils/sendResponse.js";
import { escapeRegex } from "../utils/commonMethod.js";

export const subscribe = catchAsync(async (req, res) => {
  const email = String(req.body.email || "").toLowerCase().trim();

  if (!email || !validator.isEmail(email)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Enter a valid email address");
  }

  await Subscriber.findOneAndUpdate(
    { email },
    { email, isActive: true },
    { upsert: true, new: true }
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Thank you! You are on the list.",
    data: null,
  });
});

// admin
export const getSubscribers = catchAsync(async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 25, 1), 200);
  const filter = {};

  if (req.query.status === "active") filter.isActive = true;
  if (req.query.status === "inactive") filter.isActive = false;
  if (req.query.q?.trim()) {
    filter.email = new RegExp(escapeRegex(req.query.q.trim()), "i");
  }

  const [subscribers, total, active] = await Promise.all([
    Subscriber.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Subscriber.countDocuments(filter),
    Subscriber.countDocuments({ isActive: true }),
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Subscribers fetched successfully",
    data: subscribers,
    meta: { page, limit, total, totalPage: Math.ceil(total / limit), active },
  });
});

export const toggleSubscriber = catchAsync(async (req, res) => {
  const sub = await Subscriber.findById(req.params.id);
  if (!sub) throw new AppError(httpStatus.NOT_FOUND, "Subscriber not found");

  sub.isActive = !sub.isActive;
  await sub.save();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: sub.isActive ? "Subscriber re-activated" : "Subscriber deactivated",
    data: sub,
  });
});

export const deleteSubscriber = catchAsync(async (req, res) => {
  const sub = await Subscriber.findByIdAndDelete(req.params.id);
  if (!sub) throw new AppError(httpStatus.NOT_FOUND, "Subscriber not found");

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Subscriber removed",
    data: null,
  });
});
