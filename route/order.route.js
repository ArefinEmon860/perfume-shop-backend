import express from "express";
import {
  getOrderConfig,
  createOrder,
  getMyOrders,
  trackOrder,
  cancelMyOrder,
  getAllOrders,
  getOrderById,
  updateOrderStatus,
  updateOrderMeta,
  markAdminCreated,
} from "../controller/order.controller.js";
import {
  protect,
  isadmin,
  optionalAuth,
} from "../middleware/auth.middleware.js";

const router = express.Router();

// public
router.get("/config", getOrderConfig);
router.get("/track", trackOrder);
router.post("/", optionalAuth, createOrder);

// customer
router.get("/my", protect, getMyOrders);
router.patch("/:id/cancel", protect, cancelMyOrder);

// admin
router.get("/", protect, isadmin, getAllOrders);
router.post("/admin", protect, isadmin, markAdminCreated, createOrder);
router.get("/:id", protect, isadmin, getOrderById);
router.patch("/:id/status", protect, isadmin, updateOrderStatus);
router.patch("/:id/meta", protect, isadmin, updateOrderMeta);

export default router;
