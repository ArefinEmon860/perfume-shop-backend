import express from "express";
import {
  getMyWishlist,
  toggleWishlist,
  mergeWishlist,
} from "../controller/wishlist.controller.js";
import { protect } from "../middleware/auth.middleware.js";

const router = express.Router();

router.post("/toggle", protect, toggleWishlist);
router.post("/merge", protect, mergeWishlist);
router.get("/my", protect, getMyWishlist);

export default router;
