import mongoose from "mongoose";

export const FRAGRANCE_TYPES = [
  "eau-de-parfum",
  "eau-de-toilette",
  "extrait-de-parfum",
  "attar",
  "perfume-oil",
  "body-spray",
];

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "Product name is required"],
      trim: true,
    },

    slug: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    brand: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Brand",
      required: [true, "Brand is required"],
      index: true,
    },

    // denormalized for fast filtering / listing
    brandName: { type: String, required: true, trim: true },
    brandSlug: { type: String, required: true, lowercase: true, index: true },

    // who it is for (a product can be in both lists)
    genders: {
      type: [String],
      enum: ["men", "women"],
      default: [],
      index: true,
    },

    fragranceType: {
      type: String,
      enum: FRAGRANCE_TYPES,
      required: [true, "Fragrance type is required"],
      index: true,
    },

    // display label ("100 ml", "Set") + numeric value for filtering
    size: { type: String, default: "" },
    sizeMl: { type: Number, default: 0 },

    price: {
      type: Number,
      required: [true, "Price is required"],
      min: 0,
    },

    oldPrice: {
      type: Number,
      default: 0,
      min: 0,
    },

    discountPercent: {
      type: Number,
      default: 0,
    },

    description: { type: String, default: "", trim: true },

    notes: {
      top: { type: [String], default: [] },
      heart: { type: [String], default: [] },
      base: { type: [String], default: [] },
    },

    images: [
      {
        public_id: { type: String, default: "" },
        url: { type: String, default: "" },
      },
    ],

    // colors used by the storefront to draw a bottle when there is no photo yet
    theme: {
      primary: { type: String, default: "#1b1f45" },
      secondary: { type: String, default: "#c9a45c" },
    },

    stock: { type: Number, default: 50, min: 0 },
    soldCount: { type: Number, default: 0 },

    ratingAvg: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },

    isBestSeller: { type: Boolean, default: false },
    isFeatured: { type: Boolean, default: false },
    // "For Her" / "For Him" banner on the home page
    featuredFor: { type: String, enum: ["men", "women", null], default: null },
    isNewArrival: { type: Boolean, default: false },
    comingSoon: { type: Boolean, default: false },
    authentic: { type: Boolean, default: true },
    isActive: { type: Boolean, default: true, index: true },

    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true }
);

productSchema.index({ name: "text", brandName: "text" });

// keep discountPercent in sync
productSchema.pre("validate", function () {
  if (this.oldPrice && this.oldPrice > this.price) {
    this.discountPercent = Math.round(
      ((this.oldPrice - this.price) / this.oldPrice) * 100
    );
  } else {
    this.discountPercent = 0;
  }
});

const Product = mongoose.model("Product", productSchema);

export default Product;
