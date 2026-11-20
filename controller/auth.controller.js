import User from "../model/user.model.js";
import AppError from "../errors/AppError.js";
import catchAsync from "../utils/catchAsync.js";
import httpStatus from "http-status";
import sendResponse from "../utils/sendResponse.js";
import jwt from "jsonwebtoken";
import { createToken } from "../utils/authToken.js";
import { generateOTP } from "../utils/commonMethod.js";
import { sendEmail, otpTemplate } from "../utils/sendEmail.js";

const isDev = process.env.NODE_ENV !== "production";

const BD_PHONE = /^(?:\+?88)?01[3-9]\d{8}$/;

const issueTokens = (user) => {
  const payload = { _id: user._id, email: user.email, role: user.role };

  const accessToken = createToken(payload, process.env.JWT_ACCESS_SECRET, "1d");
  const refreshToken = createToken(
    payload,
    process.env.JWT_REFRESH_SECRET,
    "7d"
  );

  return { accessToken, refreshToken };
};

export const register = catchAsync(async (req, res) => {
  const { name, email, password, confirmPassword, phoneNumber } = req.body;

  if (!name || !email || !password || !confirmPassword || !phoneNumber) {
    throw new AppError(httpStatus.BAD_REQUEST, "All fields required");
  }

  if (password !== confirmPassword) {
    throw new AppError(httpStatus.BAD_REQUEST, "Passwords not match");
  }

  if (password.length < 6) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Password must be at least 6 characters"
    );
  }

  if (!BD_PHONE.test(String(phoneNumber).trim())) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Enter a valid Bangladeshi phone number"
    );
  }

  const normalizedEmail = email.toLowerCase().trim();
  const exists = await User.findOne({ email: normalizedEmail });

  if (exists && exists.isEmailVerified) {
    throw new AppError(httpStatus.BAD_REQUEST, "Email already exists");
  }

  // an unverified account can register again (resend OTP)
  const user =
    exists ||
    new User({
      email: normalizedEmail,
    });

  user.name = name;
  user.phoneNumber = phoneNumber;
  user.password = password;
  user.role = "user"; // admins are only created by the seed script

  const otp = generateOTP();
  user.setOTP(otp);
  await user.save();

  await sendEmail(
    user.email,
    "Verify your email",
    otpTemplate("Verify your email", otp)
  );

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Registered successfully. Verify OTP sent to email.",
    data: {
      email: user.email,
      ...(isDev && { otp }), // dev only
    },
  });
});

export const resendOTP = catchAsync(async (req, res) => {
  const { email } = req.body;

  if (!email) {
    throw new AppError(httpStatus.BAD_REQUEST, "Email is required");
  }

  const user = await User.findOne({ email: email.toLowerCase().trim() });

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found");
  }

  if (user.isEmailVerified) {
    throw new AppError(httpStatus.BAD_REQUEST, "Email already verified");
  }

  const otp = generateOTP();
  user.setOTP(otp);
  await user.save();

  await sendEmail(
    user.email,
    "Verify your email",
    otpTemplate("Verify your email", otp)
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "OTP sent",
    data: { email: user.email, ...(isDev && { otp }) },
  });
});

export const verifyEmail = catchAsync(async (req, res) => {
  const { email, otp } = req.body;

  if (!email || !otp) {
    throw new AppError(httpStatus.BAD_REQUEST, "Email and OTP are required");
  }

  const user = await User.findOne({ email: email.toLowerCase().trim() });

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found");
  }

  if (!user.isOTPValid(otp)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid or expired OTP");
  }

  user.isEmailVerified = true;
  user.clearOTP();

  const { accessToken, refreshToken } = issueTokens(user);
  user.refreshToken = refreshToken;
  await user.save();

  // verified users are signed in right away
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Email verified successfully",
    data: {
      user,
      accessToken,
      refreshToken,
    },
  });
});

export const login = catchAsync(async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    throw new AppError(httpStatus.BAD_REQUEST, "Email and password required");
  }

  const user = await User.findOne({
    email: email.toLowerCase().trim(),
  }).select("+password");

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found");
  }

  if (user.isBlocked) {
    throw new AppError(httpStatus.FORBIDDEN, "User is blocked");
  }

  if (!user.isEmailVerified) {
    throw new AppError(httpStatus.FORBIDDEN, "Email not verified");
  }

  const match = await user.comparePassword(password);

  if (!match) {
    throw new AppError(httpStatus.FORBIDDEN, "Wrong password");
  }

  const { accessToken, refreshToken } = issueTokens(user);

  user.refreshToken = refreshToken;
  await user.save();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Login successful",
    data: {
      user,
      accessToken,
      refreshToken,
    },
  });
});

export const refreshAccessToken = catchAsync(async (req, res) => {
  const { refreshToken } = req.body;

  if (!refreshToken) {
    throw new AppError(httpStatus.BAD_REQUEST, "Refresh token is required");
  }

  let decoded;
  try {
    decoded = jwt.verify(refreshToken, process.env.JWT_REFRESH_SECRET);
  } catch (error) {
    throw new AppError(httpStatus.UNAUTHORIZED, "Invalid refresh token");
  }

  const user = await User.findById(decoded._id);

  if (!user || user.refreshToken !== refreshToken) {
    throw new AppError(httpStatus.UNAUTHORIZED, "Invalid refresh token");
  }

  const tokens = issueTokens(user);
  user.refreshToken = tokens.refreshToken;
  await user.save();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Token refreshed",
    data: tokens,
  });
});

export const forgetPassword = catchAsync(async (req, res) => {
  const { email } = req.body;

  if (!email) {
    throw new AppError(httpStatus.BAD_REQUEST, "Email is required");
  }

  const user = await User.findOne({ email: email.toLowerCase().trim() });

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found");
  }

  const otp = generateOTP();

  user.setResetPasswordOTP(otp);
  await user.save();

  await sendEmail(
    user.email,
    "Reset your password",
    otpTemplate("Reset your password", otp)
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "OTP sent",
    data: {
      email: user.email,
      ...(isDev && { otp }), // dev only
    },
  });
});

export const verifyResetPasswordOTP = catchAsync(async (req, res) => {
  const { email, otp } = req.body;

  if (!email || !otp) {
    throw new AppError(httpStatus.BAD_REQUEST, "Email and OTP are required");
  }

  const user = await User.findOne({
    email: email.toLowerCase().trim(),
  });

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found");
  }

  if (!user.isResetPasswordOTPValid(otp)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid or expired OTP");
  }

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "OTP verified successfully",
    data: {
      email: user.email,
      resetOtpVerified: true,
    },
  });
});

export const resetPassword = catchAsync(async (req, res) => {
  const { email, otp, password, confirmPassword } = req.body;

  if (!email || !otp || !password || !confirmPassword) {
    throw new AppError(httpStatus.BAD_REQUEST, "All fields required");
  }

  if (password !== confirmPassword) {
    throw new AppError(httpStatus.BAD_REQUEST, "Passwords not match");
  }

  if (password.length < 6) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Password must be at least 6 characters"
    );
  }

  const user = await User.findOne({
    email: email.toLowerCase().trim(),
  }).select("+password");

  if (!user) {
    throw new AppError(httpStatus.NOT_FOUND, "User not found");
  }

  if (!user.isResetPasswordOTPValid(otp)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid or expired OTP");
  }

  user.password = password;
  user.refreshToken = null;
  user.clearResetPasswordOTP();

  await user.save();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Password reset successful",
  });
});

export const logout = catchAsync(async (req, res) => {
  const userId = req.user?._id;

  if (!userId) {
    throw new AppError(httpStatus.UNAUTHORIZED, "Unauthorized");
  }

  await User.findByIdAndUpdate(userId, {
    refreshToken: "",
  });

  res.clearCookie("refreshToken");

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Logged out successfully",
    data: {},
  });
});
