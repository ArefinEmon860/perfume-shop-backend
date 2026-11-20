import express from "express";
import {
  createReview,
  getProductReviews,
  getAllReviews,
  deleteReview,
} from "../controller/review.controller.js";
import { protect, isadmin } from "../middleware/auth.middleware.js";

const router = express.Router();

router.get("/product/:productId", getProductReviews);
router.get("/admin/all", protect, isadmin, getAllReviews);
router.post("/", protect, createReview);
router.delete("/:id", protect, deleteReview);

export default router;
