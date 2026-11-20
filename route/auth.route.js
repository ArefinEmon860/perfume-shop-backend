import express from "express";
import {
  register,
  resendOTP,
  login,
  verifyEmail,
  refreshAccessToken,
  forgetPassword,
  resetPassword,
  verifyResetPasswordOTP,
  logout,
} from "../controller/auth.controller.js";
import { protect } from "../middleware/auth.middleware.js";

const router = express.Router();

router.post("/register", register);
router.post("/resend-otp", resendOTP);
router.post("/verify-email", verifyEmail);
router.post("/login", login);
router.post("/refresh-token", refreshAccessToken);
router.post("/forget-password", forgetPassword);
router.post("/verify-reset-otp", verifyResetPasswordOTP);
router.post("/reset-password", resetPassword);
router.post("/logout", protect, logout);

export default router;
