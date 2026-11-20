import express from "express";
import {
  subscribe,
  getSubscribers,
  toggleSubscriber,
  deleteSubscriber,
} from "../controller/newsletter.controller.js";
import { protect, isadmin } from "../middleware/auth.middleware.js";

const router = express.Router();

router.post("/subscribe", subscribe);
router.get("/", protect, isadmin, getSubscribers);
router.patch("/:id/toggle", protect, isadmin, toggleSubscriber);
router.delete("/:id", protect, isadmin, deleteSubscriber);

export default router;
