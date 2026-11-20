import express from "express";
import {
  getProducts,
  getFacets,
  getHome,
  getProductBySlug,
  getAdminProducts,
  getAdminProductById,
  bulkUpdateProducts,
  bulkDeleteProducts,
  duplicateProduct,
  createProduct,
  updateProduct,
  deleteProduct,
} from "../controller/product.controller.js";
import { protect, isadmin } from "../middleware/auth.middleware.js";
import upload from "../middleware/multer.middleware.js";

const router = express.Router();

/**
 * PUBLIC ROUTES
 * IMPORTANT: static paths must come before "/:slug"
 */
router.get("/home", getHome);
router.get("/facets", getFacets);
router.get("/", getProducts);

/**
 * ADMIN ROUTES
 */
router.get("/admin/all", protect, isadmin, getAdminProducts);
router.patch("/admin/bulk", protect, isadmin, bulkUpdateProducts);
router.post("/admin/bulk-delete", protect, isadmin, bulkDeleteProducts);
router.get("/admin/:id", protect, isadmin, getAdminProductById);
router.post("/:id/duplicate", protect, isadmin, duplicateProduct);
router.post("/", protect, isadmin, upload.array("images", 5), createProduct);
router.put("/:id", protect, isadmin, upload.array("images", 5), updateProduct);
router.delete("/:id", protect, isadmin, deleteProduct);

router.get("/:slug", getProductBySlug);

export default router;
