import express from "express";
import {
  validateCouponCode,
  getCoupons,
  createCoupon,
  updateCoupon,
  deleteCoupon,
} from "../controller/coupon.controller.js";
import { protect, isadmin } from "../middleware/auth.middleware.js";

const router = express.Router();

router.post("/validate", validateCouponCode);

router.get("/", protect, isadmin, getCoupons);
router.post("/", protect, isadmin, createCoupon);
router.put("/:id", protect, isadmin, updateCoupon);
router.delete("/:id", protect, isadmin, deleteCoupon);

export default router;
