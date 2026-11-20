import httpStatus from "http-status";
import catchAsync from "../utils/catchAsync.js";
import AppError from "../errors/AppError.js";
import sendResponse from "../utils/sendResponse.js";
import { toCsv } from "../utils/csv.js";
import { getStoreSettings } from "../utils/settings.js";
import Order, { ORDER_STATUSES } from "../model/order.model.js";
import Product from "../model/product.model.js";
import User from "../model/user.model.js";
import Review from "../model/review.model.js";
import Subscriber from "../model/subscriber.model.js";
import { buildOrderFilter } from "./order.controller.js";

// Bangladesh has no daylight saving: always UTC+6
const OFFSET = 6 * 60 * 60 * 1000;

const dayStart = (daysAgo = 0) => {
  const n = new Date(Date.now() + OFFSET);
  return new Date(
    Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), n.getUTCDate() - daysAgo) - OFFSET
  );
};

const monthStart = () => {
  const n = new Date(Date.now() + OFFSET);
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1) - OFFSET);
};

const dayKey = (date) => new Date(date.getTime() + OFFSET).toISOString().slice(0, 10);

const live = { status: { $ne: "cancelled" } };

const sumOrders = async (match) => {
  const [row] = await Order.aggregate([
    { $match: { ...live, ...match } },
    { $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: "$total" } } },
  ]);
  return { orders: row?.orders || 0, revenue: row?.revenue || 0 };
};

/**
 * ✅ DASHBOARD NUMBERS
 * GET /admin/stats?range=7|30|90
 */
export const getStats = catchAsync(async (req, res) => {
  const range = [7, 30, 90].includes(Number(req.query.range))
    ? Number(req.query.range)
    : 30;

  const { lowStockThreshold } = await getStoreSettings();
  const since = dayStart(range - 1);
  const prevSince = dayStart(range * 2 - 1);

  const stockFilter = { isActive: true, comingSoon: false };

  const [
    statusAgg,
    today,
    month,
    lifetime,
    current,
    previous,
    daily,
    topProducts,
    payments,
    recentOrders,
    lowStock,
    customers,
    newCustomers,
    activeProducts,
    lowStockCount,
    outOfStockCount,
    subscribers,
    reviews,
  ] = await Promise.all([
    Order.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    sumOrders({ createdAt: { $gte: dayStart(0) } }),
    sumOrders({ createdAt: { $gte: monthStart() } }),
    sumOrders({}),
    sumOrders({ createdAt: { $gte: since } }),
    sumOrders({ createdAt: { $gte: prevSince, $lt: since } }),
    Order.aggregate([
      { $match: { ...live, createdAt: { $gte: since } } },
      {
        $group: {
          _id: {
            $dateToString: { format: "%Y-%m-%d", date: "$createdAt", timezone: "Asia/Dhaka" },
          },
          orders: { $sum: 1 },
          revenue: { $sum: "$total" },
        },
      },
    ]),
    Order.aggregate([
      { $match: { ...live, createdAt: { $gte: since } } },
      { $unwind: "$items" },
      {
        $group: {
          _id: "$items.productId",
          name: { $first: "$items.name" },
          brandName: { $first: "$items.brandName" },
          image: { $first: "$items.image" },
          slug: { $first: "$items.slug" },
          quantity: { $sum: "$items.quantity" },
          revenue: { $sum: { $multiply: ["$items.price", "$items.quantity"] } },
        },
      },
      { $sort: { quantity: -1, revenue: -1 } },
      { $limit: 5 },
    ]),
    Order.aggregate([
      { $match: { ...live, createdAt: { $gte: since } } },
      { $group: { _id: "$paymentMethod", orders: { $sum: 1 }, revenue: { $sum: "$total" } } },
    ]),
    Order.find().sort({ createdAt: -1 }).limit(8).lean(),
    Product.find({ ...stockFilter, stock: { $lte: lowStockThreshold } })
      .select("name brandName stock slug images theme fragranceType size")
      .sort({ stock: 1 })
      .limit(8)
      .lean(),
    User.countDocuments({ role: "user", isEmailVerified: true }),
    User.countDocuments({ role: "user", isEmailVerified: true, createdAt: { $gte: since } }),
    Product.countDocuments({ isActive: true, comingSoon: false }),
    Product.countDocuments({ ...stockFilter, stock: { $gt: 0, $lte: lowStockThreshold } }),
    Product.countDocuments({ ...stockFilter, stock: 0 }),
    Subscriber.countDocuments({ isActive: true }),
    Review.countDocuments(),
  ]);

  // one point per day, missing days = 0
  const byDay = new Map(daily.map((d) => [d._id, d]));
  const salesByDay = [];
  for (let i = range - 1; i >= 0; i--) {
    const key = dayKey(dayStart(i));
    const row = byDay.get(key);
    salesByDay.push({ date: key, orders: row?.orders || 0, revenue: row?.revenue || 0 });
  }

  const statusCounts = Object.fromEntries(ORDER_STATUSES.map((s) => [s, 0]));
  statusAgg.forEach((s) => {
    statusCounts[s._id] = s.count;
  });
  statusCounts.all = Object.values(statusCounts).reduce((a, b) => a + b, 0);

  const pct = (now, before) =>
    before > 0 ? Math.round(((now - before) / before) * 100) : now > 0 ? 100 : 0;

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Stats fetched successfully",
    data: {
      range,
      lowStockThreshold,
      totals: {
        revenue: lifetime.revenue,
        orders: lifetime.orders,
        customers,
        products: activeProducts,
        subscribers,
        reviews,
        pendingOrders: statusCounts.pending,
        lowStock: lowStockCount,
        outOfStock: outOfStockCount,
      },
      today,
      month,
      period: {
        ...current,
        avgOrderValue: current.orders ? Math.round(current.revenue / current.orders) : 0,
        newCustomers,
        revenueChange: pct(current.revenue, previous.revenue),
        ordersChange: pct(current.orders, previous.orders),
      },
      statusCounts,
      salesByDay,
      topProducts,
      payments,
      recentOrders,
      lowStock,
    },
  });
});

/**
 * ✅ CSV EXPORTS
 * GET /admin/export/:type  (orders | products | customers | subscribers)
 * orders accepts the same filters as the orders list
 */
const money = (n) => Number(n || 0);

const EXPORTS = {
  orders: {
    load: (query) =>
      Order.find(buildOrderFilter(query)).select("+adminNote").sort({ createdAt: -1 }).lean(),
    columns: [
      { header: "Order No", value: (o) => o.orderNo },
      { header: "Date", value: (o) => new Date(o.createdAt).toISOString().slice(0, 16).replace("T", " ") },
      { header: "Status", value: (o) => o.status },
      { header: "Customer", value: (o) => o.customer?.name },
      { header: "Phone", value: (o) => o.customer?.phone },
      { header: "Email", value: (o) => o.customer?.email },
      { header: "Address", value: (o) => o.shippingAddress?.address },
      { header: "Area", value: (o) => o.shippingAddress?.area },
      { header: "City", value: (o) => o.shippingAddress?.city },
      { header: "Zone", value: (o) => o.shippingAddress?.zone },
      { header: "Items", value: (o) => o.items.map((i) => `${i.name} x${i.quantity}`).join("; ") },
      { header: "Subtotal", value: (o) => money(o.subtotal) },
      { header: "Discount", value: (o) => money(o.discount) },
      { header: "Coupon", value: (o) => o.couponCode },
      { header: "Delivery", value: (o) => money(o.deliveryCharge) },
      { header: "Total", value: (o) => money(o.total) },
      { header: "Payment method", value: (o) => o.paymentMethod },
      { header: "Payment status", value: (o) => o.paymentStatus || "unpaid" },
      { header: "Transaction ID", value: (o) => o.paymentRef },
      { header: "Customer note", value: (o) => o.note },
      { header: "Admin note", value: (o) => o.adminNote },
    ],
  },
  products: {
    load: () => Product.find().sort({ createdAt: -1 }).lean(),
    columns: [
      { header: "Name", value: (p) => p.name },
      { header: "Brand", value: (p) => p.brandName },
      { header: "Type", value: (p) => p.fragranceType },
      { header: "Genders", value: (p) => (p.genders || []).join("/") },
      { header: "Size", value: (p) => p.size },
      { header: "Price", value: (p) => money(p.price) },
      { header: "Old price", value: (p) => money(p.oldPrice) },
      { header: "Stock", value: (p) => p.stock },
      { header: "Sold", value: (p) => p.soldCount },
      { header: "Active", value: (p) => (p.isActive ? "yes" : "no") },
      { header: "Coming soon", value: (p) => (p.comingSoon ? "yes" : "no") },
      { header: "Slug", value: (p) => p.slug },
    ],
  },
  customers: {
    load: () => User.find({ role: "user" }).sort({ createdAt: -1 }).lean(),
    columns: [
      { header: "Name", value: (u) => u.name },
      { header: "Email", value: (u) => u.email },
      { header: "Phone", value: (u) => u.phoneNumber },
      { header: "Verified", value: (u) => (u.isEmailVerified ? "yes" : "no") },
      { header: "Blocked", value: (u) => (u.isBlocked ? "yes" : "no") },
      { header: "Joined", value: (u) => new Date(u.createdAt).toISOString().slice(0, 10) },
    ],
  },
  subscribers: {
    load: () => Subscriber.find().sort({ createdAt: -1 }).lean(),
    columns: [
      { header: "Email", value: (s) => s.email },
      { header: "Active", value: (s) => (s.isActive ? "yes" : "no") },
      { header: "Subscribed", value: (s) => new Date(s.createdAt).toISOString().slice(0, 10) },
    ],
  },
};

export const exportCsv = catchAsync(async (req, res) => {
  const def = EXPORTS[req.params.type];
  if (!def) {
    throw new AppError(httpStatus.BAD_REQUEST, "Unknown export type");
  }

  const rows = await def.load(req.query);
  const csv = toCsv(rows, def.columns);

  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="${req.params.type}-${new Date().toISOString().slice(0, 10)}.csv"`
  );
  res.status(httpStatus.OK).send(csv);
});
