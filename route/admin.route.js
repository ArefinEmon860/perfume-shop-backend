import express from "express";
import { getStats, exportCsv } from "../controller/admin.controller.js";
import { protect, isadmin } from "../middleware/auth.middleware.js";

const router = express.Router();

router.use(protect, isadmin);

router.get("/stats", getStats);
router.get("/export/:type", exportCsv);

export default router;
