import express from "express";
import {
  getMe,
  updateMe,
  changePassword,
  getAllUsers,
  getUserDetail,
  updateUserRole,
  toggleBlockUser,
} from "../controller/user.controller.js";
import { protect, isadmin } from "../middleware/auth.middleware.js";

const router = express.Router();

router.get("/me", protect, getMe);
router.put("/me", protect, updateMe);
router.put("/change-password", protect, changePassword);

// admin
router.get("/", protect, isadmin, getAllUsers);
router.get("/:id", protect, isadmin, getUserDetail);
router.patch("/:id/block", protect, isadmin, toggleBlockUser);
router.patch("/:id/role", protect, isadmin, updateUserRole);

export default router;
