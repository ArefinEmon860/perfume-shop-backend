import mongoose from "mongoose";

const { Schema } = mongoose;

export const PAYMENT_STATUSES = ["unpaid", "paid", "refunded"];

export const ORDER_STATUSES = [
  "pending",
  "confirmed",
  "shipped",
  "delivered",
  "cancelled",
];

const orderItemSchema = new Schema(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    name: { type: String, required: true },
    slug: { type: String, default: "" },
    brandName: { type: String, default: "" },
    size: { type: String, default: "" },
    image: { type: String, default: "" },
    price: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false }
);

const orderSchema = new Schema(
  {
    orderNo: { type: String, required: true, unique: true, index: true },

    // null for guest checkout
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },

    customer: {
      name: { type: String, required: true, trim: true },
      phone: { type: String, required: true, trim: true },
      email: { type: String, default: "", trim: true, lowercase: true },
    },

    shippingAddress: {
      address: { type: String, required: true, trim: true },
      area: { type: String, default: "", trim: true },
      city: { type: String, default: "", trim: true },
      zone: { type: String, enum: ["dhaka", "outside"], required: true },
    },

    items: { type: [orderItemSchema], required: true },

    subtotal: { type: Number, required: true },
    deliveryCharge: { type: Number, required: true },
    total: { type: Number, required: true },

    paymentMethod: {
      type: String,
      enum: ["cod", "bkash", "nagad"],
      default: "cod",
    },
    paymentRef: { type: String, default: "", trim: true },
    paymentStatus: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: "unpaid",
      index: true,
    },

    // coupon applied at checkout (total = subtotal - discount + deliveryCharge)
    couponCode: { type: String, default: "", trim: true, uppercase: true },
    discount: { type: Number, default: 0, min: 0 },

    // "website" = customer checkout, "admin" = created from the admin panel
    source: { type: String, enum: ["website", "admin"], default: "website" },

    // internal staff note. select:false keeps it out of every customer-facing query
    adminNote: { type: String, default: "", trim: true, select: false },

    note: { type: String, default: "", trim: true },

    status: {
      type: String,
      enum: ORDER_STATUSES,
      default: "pending",
      index: true,
    },

    statusHistory: {
      type: [
        new Schema(
          { status: { type: String, required: true }, at: { type: Date, default: Date.now } },
          { _id: false }
        ),
      ],
      default: [],
    },
  },
  { timestamps: true }
);

const Order = mongoose.model("Order", orderSchema);

export default Order;
