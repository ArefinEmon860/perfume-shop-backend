import express from "express";

import authRoute from "../route/auth.route.js";
import userRoute from "../route/user.route.js";
import productRoute from "../route/product.route.js";
import brandRoute from "../route/brand.route.js";
import wishlistRoute from "../route/wishlist.route.js";
import reviewRoute from "../route/review.route.js";
import orderRoute from "../route/order.route.js";
import newsletterRoute from "../route/newsletter.route.js";
import couponRoute from "../route/coupon.route.js";
import settingsRoute from "../route/settings.route.js";
import adminRoute from "../route/admin.route.js";

const router = express.Router();

router.use("/auth", authRoute);
router.use("/user", userRoute);
router.use("/product", productRoute);
router.use("/brand", brandRoute);
router.use("/wishlist", wishlistRoute);
router.use("/review", reviewRoute);
router.use("/order", orderRoute);
router.use("/newsletter", newsletterRoute);
router.use("/coupon", couponRoute);
router.use("/settings", settingsRoute);
router.use("/admin", adminRoute);

export default router;
