import express from "express";
import {
  getAllBrands,
  getAdminBrands,
  createBrand,
  updateBrand,
  deleteBrand,
} from "../controller/brand.controller.js";
import { protect, isadmin } from "../middleware/auth.middleware.js";
import upload from "../middleware/multer.middleware.js";

const router = express.Router();

router.get("/", getAllBrands);
router.get("/admin/all", protect, isadmin, getAdminBrands);

router.post("/", protect, isadmin, upload.single("logo"), createBrand);
router.put("/:id", protect, isadmin, upload.single("logo"), updateBrand);
router.delete("/:id", protect, isadmin, deleteBrand);

export default router;
