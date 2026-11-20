import express from "express";
import {
  getPublicSettings,
  getSettings,
  updateSettings,
} from "../controller/settings.controller.js";
import { protect, isadmin } from "../middleware/auth.middleware.js";

const router = express.Router();

router.get("/public", getPublicSettings);

router.get("/", protect, isadmin, getSettings);
router.put("/", protect, isadmin, updateSettings);

export default router;
