import httpStatus from "http-status";
import User from "../model/user.model.js";
import AppError from "../errors/AppError.js";
import catchAsync from "../utils/catchAsync.js";
import sendResponse from "../utils/sendResponse.js";
import { escapeRegex } from "../utils/commonMethod.js";
import Order from "../model/order.model.js";
import mongoose from "mongoose";

const BD_PHONE = /^(?:\+?88)?01[3-9]\d{8}$/;

export const getMe = catchAsync(async (req, res) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Profile fetched successfully",
    data: req.user,
  });
});

export const updateMe = catchAsync(async (req, res) => {
  const { name, phoneNumber, address } = req.body;
  const user = req.user;

  if (name !== undefined) {
    if (!String(name).trim()) {
      throw new AppError(httpStatus.BAD_REQUEST, "Name cannot be empty");
    }
    user.name = String(name).trim();
  }

  if (phoneNumber !== undefined) {
    if (!BD_PHONE.test(String(phoneNumber).trim())) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        "Enter a valid Bangladeshi phone number"
      );
    }
    user.phoneNumber = String(phoneNumber).trim();
  }

  if (address && typeof address === "object") {
    user.address = {
      line: String(address.line ?? user.address?.line ?? "").trim(),
      area: String(address.area ?? user.address?.area ?? "").trim(),
      city: String(address.city ?? user.address?.city ?? "").trim(),
    };
  }

  await user.save();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Profile updated successfully",
    data: user,
  });
});

export const changePassword = catchAsync(async (req, res) => {
  const { currentPassword, newPassword, confirmPassword } = req.body;

  if (!currentPassword || !newPassword || !confirmPassword) {
    throw new AppError(httpStatus.BAD_REQUEST, "All fields required");
  }

  if (newPassword !== confirmPassword) {
    throw new AppError(httpStatus.BAD_REQUEST, "Passwords not match");
  }

  if (newPassword.length < 6) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Password must be at least 6 characters"
    );
  }

  const user = await User.findById(req.user._id).select("+password");

  const match = await user.comparePassword(currentPassword);
  if (!match) {
    throw new AppError(httpStatus.FORBIDDEN, "Current password is wrong");
  }

  user.password = newPassword;
  await user.save();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Password changed successfully",
    data: null,
  });
});

// admin
export const getAllUsers = catchAsync(async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const filter = {};

  const q = String(req.query.q || req.query.search || "").trim();
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ name: rx }, { email: rx }, { phoneNumber: rx }];
  }

  if (["user", "admin"].includes(req.query.role)) filter.role = req.query.role;
  if (req.query.status === "blocked") filter.isBlocked = true;
  if (req.query.status === "active") filter.isBlocked = false;
  if (req.query.verified === "true") filter.isEmailVerified = true;
  if (req.query.verified === "false") filter.isEmailVerified = false;

  const [users, total] = await Promise.all([
    User.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    User.countDocuments(filter),
  ]);

  // order count + lifetime spend for the people on this page
  const stats = await Order.aggregate([
    { $match: { userId: { $in: users.map((u) => u._id) }, status: { $ne: "cancelled" } } },
    { $group: { _id: "$userId", orders: { $sum: 1 }, spent: { $sum: "$total" } } },
  ]);
  const statMap = new Map(stats.map((s) => [String(s._id), s]));

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Users fetched successfully",
    data: users.map((u) => ({
      ...u.toJSON(),
      orderCount: statMap.get(String(u._id))?.orders || 0,
      totalSpent: statMap.get(String(u._id))?.spent || 0,
    })),
    meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
  });
});

export const getUserDetail = catchAsync(async (req, res) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid user id");
  }

  const user = await User.findById(id);
  if (!user) throw new AppError(httpStatus.NOT_FOUND, "User not found");

  const [orders, [stats]] = await Promise.all([
    Order.find({ userId: user._id }).sort({ createdAt: -1 }).limit(20).lean(),
    Order.aggregate([
      { $match: { userId: user._id, status: { $ne: "cancelled" } } },
      { $group: { _id: null, orders: { $sum: 1 }, spent: { $sum: "$total" } } },
    ]),
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "User fetched successfully",
    data: {
      user,
      orders,
      orderCount: stats?.orders || 0,
      totalSpent: stats?.spent || 0,
    },
  });
});

export const updateUserRole = catchAsync(async (req, res) => {
  const { id } = req.params;
  const { role } = req.body;

  if (!["user", "admin"].includes(role)) {
    throw new AppError(httpStatus.BAD_REQUEST, "role must be user or admin");
  }

  if (String(req.user._id) === String(id)) {
    throw new AppError(httpStatus.BAD_REQUEST, "You cannot change your own role");
  }

  const user = await User.findById(id);
  if (!user) throw new AppError(httpStatus.NOT_FOUND, "User not found");

  if (role === "admin" && !user.isEmailVerified) {
    throw new AppError(httpStatus.BAD_REQUEST, "Only verified users can become admin");
  }

  user.role = role;
  if (role === "admin") user.isBlocked = false;
  await user.save();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: role === "admin" ? "User is now an admin" : "Admin rights removed",
    data: user,
  });
});

export const toggleBlockUser = catchAsync(async (req, res) => {
  const user = await User.findById(req.params.id);

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found");
  }

  if (user.role === "admin") {
    throw new AppError(httpStatus.FORBIDDEN, "Cannot block an admin");
  }

  user.isBlocked = !user.isBlocked;
  await user.save();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: user.isBlocked ? "User blocked" : "User unblocked",
    data: user,
  });
});
