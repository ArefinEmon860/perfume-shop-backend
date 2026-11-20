import mongoose from "mongoose";
import httpStatus from "http-status";
import catchAsync from "../utils/catchAsync.js";
import AppError from "../errors/AppError.js";
import sendResponse from "../utils/sendResponse.js";
import { generateOrderNo, escapeRegex } from "../utils/commonMethod.js";
import { sendEmail, orderTemplate, statusTemplate } from "../utils/sendEmail.js";
import { getStoreSettings } from "../utils/settings.js";
import {
  validateCoupon,
  reserveCoupon,
  adjustCouponUsage,
} from "../utils/coupon.js";
import Order, { ORDER_STATUSES, PAYMENT_STATUSES } from "../model/order.model.js";
import Product from "../model/product.model.js";

const BD_PHONE = /^(?:\+?88)?01[3-9]\d{8}$/;
const MAX_QTY = 10;

const getDeliveryConfig = async () => {
  const s = await getStoreSettings();
  return {
    insideDhaka: s.deliveryInsideDhaka,
    outsideDhaka: s.deliveryOutsideDhaka,
    freeDeliveryMin: s.freeDeliveryMin,
  };
};

const calcDelivery = (cfg, zone, subtotal) => {
  if (cfg.freeDeliveryMin > 0 && subtotal >= cfg.freeDeliveryMin) return 0;
  return zone === "dhaka" ? cfg.insideDhaka : cfg.outsideDhaka;
};

// customers must never see the internal admin note
const publicOrder = (order) => {
  const obj = typeof order.toObject === "function" ? order.toObject() : { ...order };
  delete obj.adminNote;
  return obj;
};

const restoreStock = async (items) => {
  for (const item of items) {
    await Product.findByIdAndUpdate(item.productId, {
      $inc: { stock: item.quantity, soldCount: -item.quantity },
    });
  }
};

// start of the day in Bangladesh time (UTC+6)
const dhakaDate = (value, endOfDay = false) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return null;
  const d = new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00"}+06:00`);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const markAdminCreated = (req, res, next) => {
  req.adminCreated = true;
  next();
};

export const getOrderConfig = catchAsync(async (req, res) => {
  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Order config fetched",
    data: await getDeliveryConfig(),
  });
});

/**
 * ✅ CREATE ORDER (guest, logged-in, or created by an admin)
 * prices always come from the database, never from the client
 */
export const createOrder = catchAsync(async (req, res) => {
  const {
    items,
    customer,
    shippingAddress,
    paymentMethod = "cod",
    paymentRef,
    note,
    couponCode,
  } = req.body;

  const byAdmin = Boolean(req.adminCreated);
  const actor = byAdmin ? null : req.user;

  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError(httpStatus.BAD_REQUEST, "Your cart is empty");
  }

  if (!customer?.name?.trim() || !customer?.phone?.trim()) {
    throw new AppError(httpStatus.BAD_REQUEST, "Name and phone are required");
  }

  if (!BD_PHONE.test(customer.phone.trim())) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Enter a valid Bangladeshi phone number"
    );
  }

  if (!shippingAddress?.address?.trim()) {
    throw new AppError(httpStatus.BAD_REQUEST, "Delivery address is required");
  }

  if (!["dhaka", "outside"].includes(shippingAddress.zone)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Select a delivery zone");
  }

  if (!["cod", "bkash", "nagad"].includes(paymentMethod)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid payment method");
  }

  if (paymentMethod !== "cod" && !paymentRef?.trim() && !byAdmin) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Transaction ID is required for mobile payments"
    );
  }

  // merge duplicate lines
  const qtyMap = new Map();
  for (const line of items) {
    if (!mongoose.Types.ObjectId.isValid(line?.productId)) {
      throw new AppError(httpStatus.BAD_REQUEST, "Invalid product in cart");
    }
    const qty = Number(line.quantity);
    if (!Number.isInteger(qty) || qty < 1) {
      throw new AppError(httpStatus.BAD_REQUEST, "Invalid quantity");
    }
    qtyMap.set(line.productId, (qtyMap.get(line.productId) || 0) + qty);
  }

  const products = await Product.find({
    _id: { $in: [...qtyMap.keys()] },
    isActive: true,
    comingSoon: false,
  });

  if (products.length !== qtyMap.size) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Some items in your cart are no longer available"
    );
  }

  const orderItems = [];
  let subtotal = 0;

  for (const product of products) {
    const quantity = Math.min(qtyMap.get(product._id.toString()), MAX_QTY);

    if (product.stock < quantity) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        `${product.name} has only ${product.stock} left in stock`
      );
    }

    subtotal += product.price * quantity;
    orderItems.push({
      productId: product._id,
      name: product.name,
      slug: product.slug,
      brandName: product.brandName,
      size: product.size,
      image: product.images?.[0]?.url || "",
      price: product.price,
      quantity,
    });
  }

  // coupon is validated before anything is reserved
  let couponInfo = null;
  if (couponCode && String(couponCode).trim()) {
    couponInfo = await validateCoupon(couponCode, subtotal);
  }

  // reserve stock (atomic per product, roll back on failure)
  const reserved = [];
  let couponReserved = false;
  const rollback = async () => {
    await restoreStock(reserved);
    if (couponReserved) await adjustCouponUsage(couponInfo.coupon.code, -1);
  };

  try {
    for (const item of orderItems) {
      const updated = await Product.findOneAndUpdate(
        { _id: item.productId, stock: { $gte: item.quantity } },
        { $inc: { stock: -item.quantity, soldCount: item.quantity } }
      );

      if (!updated) {
        throw new AppError(
          httpStatus.BAD_REQUEST,
          `${item.name} just went out of stock`
        );
      }
      reserved.push(item);
    }

    if (couponInfo) {
      const taken = await reserveCoupon(couponInfo.coupon._id);
      if (!taken) {
        throw new AppError(httpStatus.BAD_REQUEST, "This coupon has been fully used");
      }
      couponReserved = true;
    }
  } catch (error) {
    await rollback();
    throw error;
  }

  const cfg = await getDeliveryConfig();
  let deliveryCharge = calcDelivery(cfg, shippingAddress.zone, subtotal);

  // admins can override the delivery charge for manual orders
  if (
    byAdmin &&
    req.body.deliveryCharge !== undefined &&
    req.body.deliveryCharge !== "" &&
    Number(req.body.deliveryCharge) >= 0
  ) {
    deliveryCharge = Math.round(Number(req.body.deliveryCharge));
  }

  const discount = couponInfo?.discount || 0;

  const initialStatus =
    byAdmin &&
    ORDER_STATUSES.includes(req.body.status) &&
    req.body.status !== "cancelled"
      ? req.body.status
      : "pending";

  const paymentStatus =
    byAdmin && PAYMENT_STATUSES.includes(req.body.paymentStatus)
      ? req.body.paymentStatus
      : initialStatus === "delivered" && paymentMethod === "cod"
      ? "paid"
      : "unpaid";

  let order;
  try {
    order = await Order.create({
      orderNo: generateOrderNo(),
      userId: actor?._id || null,
      customer: {
        name: customer.name.trim(),
        phone: customer.phone.trim(),
        email: (customer.email || actor?.email || "").trim(),
      },
      shippingAddress: {
        address: shippingAddress.address.trim(),
        area: shippingAddress.area?.trim() || "",
        city: shippingAddress.city?.trim() || "",
        zone: shippingAddress.zone,
      },
      items: orderItems,
      subtotal,
      discount,
      couponCode: couponInfo?.coupon.code || "",
      deliveryCharge,
      total: subtotal - discount + deliveryCharge,
      paymentMethod,
      paymentRef: paymentRef?.trim() || "",
      paymentStatus,
      note: note?.trim() || "",
      adminNote: byAdmin ? String(req.body.adminNote || "").trim() : "",
      source: byAdmin ? "admin" : "website",
      status: initialStatus,
      statusHistory: [{ status: initialStatus }],
    });
  } catch (error) {
    await rollback();
    throw error;
  }

  // confirmation email is best-effort
  if (order.customer.email) {
    sendEmail(
      order.customer.email,
      `Order ${order.orderNo} received`,
      orderTemplate(order)
    ).catch((err) => console.error("Order email failed:", err.message));
  }

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Order placed successfully",
    data: publicOrder(order),
  });
});

/**
 * ✅ MY ORDERS
 */
export const getMyOrders = catchAsync(async (req, res) => {
  const orders = await Order.find({ userId: req.user._id })
    .sort({ createdAt: -1 })
    .lean();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Orders fetched successfully",
    data: orders,
  });
});

/**
 * ✅ TRACK ORDER (guest) - order number + phone
 */
export const trackOrder = catchAsync(async (req, res) => {
  const { orderNo, phone } = req.query;

  if (!orderNo || !phone) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Order number and phone are required"
    );
  }

  const order = await Order.findOne({
    orderNo: String(orderNo).trim().toUpperCase(),
    "customer.phone": String(phone).trim(),
  }).lean();

  if (!order) {
    throw new AppError(
      httpStatus.NOT_FOUND,
      "No order found with these details"
    );
  }

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Order fetched successfully",
    data: order,
  });
});

/**
 * ✅ CANCEL (owner, only while pending)
 */
export const cancelMyOrder = catchAsync(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid order id");
  }

  const order = await Order.findOne({ _id: id, userId: req.user._id });

  if (!order) {
    throw new AppError(httpStatus.NOT_FOUND, "Order not found");
  }

  if (order.status !== "pending") {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "Only pending orders can be cancelled"
    );
  }

  order.status = "cancelled";
  order.statusHistory.push({ status: "cancelled" });
  await order.save();

  await restoreStock(order.items);
  await adjustCouponUsage(order.couponCode, -1);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Order cancelled",
    data: publicOrder(order),
  });
});

/**
 * =========================
 * ADMIN
 * =========================
 */
const buildOrderFilter = (query, { withStatus = true } = {}) => {
  const filter = {};

  if (withStatus && query.status) {
    if (!ORDER_STATUSES.includes(query.status)) {
      throw new AppError(httpStatus.BAD_REQUEST, "Invalid status");
    }
    filter.status = query.status;
  }

  if (query.paymentStatus) {
    if (!PAYMENT_STATUSES.includes(query.paymentStatus)) {
      throw new AppError(httpStatus.BAD_REQUEST, "Invalid payment status");
    }
    // orders created before this field existed count as unpaid
    filter.paymentStatus =
      query.paymentStatus === "unpaid"
        ? { $in: ["unpaid", null] }
        : query.paymentStatus;
  }

  if (["cod", "bkash", "nagad"].includes(query.paymentMethod)) {
    filter.paymentMethod = query.paymentMethod;
  }

  if (["dhaka", "outside"].includes(query.zone)) {
    filter["shippingAddress.zone"] = query.zone;
  }

  if (["website", "admin"].includes(query.source)) {
    filter.source = query.source;
  }

  const q = String(query.q || query.search || "").trim();
  if (q) {
    const rx = new RegExp(escapeRegex(q), "i");
    filter.$or = [
      { orderNo: rx },
      { "customer.name": rx },
      { "customer.phone": rx },
      { "customer.email": rx },
    ];
  }

  const from = dhakaDate(query.from);
  const to = dhakaDate(query.to, true);
  if (from || to) {
    filter.createdAt = {};
    if (from) filter.createdAt.$gte = from;
    if (to) filter.createdAt.$lte = to;
  }

  return filter;
};

export { buildOrderFilter };

/**
 * ✅ ADMIN: LIST ORDERS (search, status, payment, date range)
 */
export const getAllOrders = catchAsync(async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const filter = buildOrderFilter(req.query);

  const [orders, total, counts] = await Promise.all([
    Order.find(filter)
      .select("+adminNote")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Order.countDocuments(filter),
    // tab counters ignore the status filter itself
    Order.aggregate([
      { $match: buildOrderFilter(req.query, { withStatus: false }) },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),
  ]);

  const statusCounts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0]));
  counts.forEach((c) => {
    statusCounts[c._id] = c.count;
  });
  statusCounts.all = Object.values(statusCounts).reduce((a, b) => a + b, 0);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Orders fetched successfully",
    data: orders,
    meta: { page, limit, total, totalPage: Math.ceil(total / limit), statusCounts },
  });
});

/**
 * ✅ ADMIN: ONE ORDER
 */
export const getOrderById = catchAsync(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid order id");
  }

  const order = await Order.findById(id)
    .select("+adminNote")
    .populate("userId", "name email phoneNumber")
    .lean();

  if (!order) {
    throw new AppError(httpStatus.NOT_FOUND, "Order not found");
  }

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Order fetched successfully",
    data: order,
  });
});

/**
 * ✅ ADMIN: UPDATE STATUS
 */
export const updateOrderStatus = catchAsync(async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid order id");
  }

  if (!ORDER_STATUSES.includes(status)) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      `status must be one of: ${ORDER_STATUSES.join(", ")}`
    );
  }

  const order = await Order.findById(id);
  if (!order) {
    throw new AppError(httpStatus.NOT_FOUND, "Order not found");
  }

  if (order.status === status) {
    return sendResponse(res, {
      statusCode: httpStatus.OK,
      success: true,
      message: "Order status unchanged",
      data: order,
    });
  }

  const wasCancelled = order.status === "cancelled";

  // put stock (and the coupon use) back when an order is cancelled,
  // take them again if it is re-opened
  if (status === "cancelled" && !wasCancelled) {
    await restoreStock(order.items);
    await adjustCouponUsage(order.couponCode, -1);
  } else if (status !== "cancelled" && wasCancelled) {
    for (const item of order.items) {
      await Product.findByIdAndUpdate(item.productId, {
        $inc: { stock: -item.quantity, soldCount: item.quantity },
      });
    }
    await adjustCouponUsage(order.couponCode, 1);
  }

  order.status = status;
  order.statusHistory.push({ status });

  // cash on delivery is collected when the parcel is delivered
  if (
    status === "delivered" &&
    order.paymentMethod === "cod" &&
    (!order.paymentStatus || order.paymentStatus === "unpaid")
  ) {
    order.paymentStatus = "paid";
  }

  await order.save();

  if (order.customer.email && status !== "pending") {
    sendEmail(
      order.customer.email,
      `Order ${order.orderNo} is ${status}`,
      statusTemplate(order)
    ).catch((err) => console.error("Status email failed:", err.message));
  }

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Order status updated",
    data: order,
  });
});

/**
 * ✅ ADMIN: PAYMENT STATUS + INTERNAL NOTE
 */
export const updateOrderMeta = catchAsync(async (req, res) => {
  const { id } = req.params;
  const { paymentStatus, adminNote } = req.body;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid order id");
  }

  const update = {};

  if (paymentStatus !== undefined) {
    if (!PAYMENT_STATUSES.includes(paymentStatus)) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        `paymentStatus must be one of: ${PAYMENT_STATUSES.join(", ")}`
      );
    }
    update.paymentStatus = paymentStatus;
  }

  if (adminNote !== undefined) {
    update.adminNote = String(adminNote).trim().slice(0, 1000);
  }

  const order = await Order.findByIdAndUpdate(id, update, { new: true }).select(
    "+adminNote"
  );

  if (!order) {
    throw new AppError(httpStatus.NOT_FOUND, "Order not found");
  }

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Order updated",
    data: order,
  });
});
