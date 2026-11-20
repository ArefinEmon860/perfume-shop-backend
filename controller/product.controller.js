import mongoose from "mongoose";
import httpStatus from "http-status";
import catchAsync from "../utils/catchAsync.js";
import AppError from "../errors/AppError.js";
import sendResponse from "../utils/sendResponse.js";
import {
  uploadOnCloudinary,
  deleteFromCloudinary,
  slugify,
  escapeRegex,
} from "../utils/commonMethod.js";
import Product, { FRAGRANCE_TYPES } from "../model/product.model.js";
import Brand from "../model/brand.model.js";
import Wishlist from "../model/wishlist.model.js";
import { getStoreSettings } from "../utils/settings.js";

/**
 * =========================
 * HELPERS
 * =========================
 */
const LIST_SELECT = "-description -notes -__v";

// storefront collections -> mongo filter
const COLLECTION_FILTERS = {
  all: {},
  men: { genders: "men" },
  women: { genders: "women" },
  "attar-oils": {
    fragranceType: { $in: ["attar", "perfume-oil", "extrait-de-parfum"] },
  },
  "body-sprays": { fragranceType: "body-spray" },
  "mini-travel": { sizeMl: { $gt: 0, $lte: 30 } },
};

const SORTS = {
  recommended: { sortOrder: 1, createdAt: -1 },
  newest: { createdAt: -1 },
  "price-asc": { price: 1 },
  "price-desc": { price: -1 },
  bestsellers: { soldCount: -1, isBestSeller: -1, createdAt: -1 },
  discount: { discountPercent: -1 },
  "name-asc": { name: 1 },
};

const parseCsv = (value) =>
  String(value || "")
    .split(",")
    .map((v) => v.trim())
    .filter(Boolean);

const parseJSON = (value, fieldName) => {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch (error) {
    throw new AppError(httpStatus.BAD_REQUEST, `Invalid ${fieldName} format`);
  }
};

const parseList = (value, fieldName) => {
  if (value === undefined) return undefined;
  if (Array.isArray(value)) return value;
  if (typeof value === "string" && value.trim().startsWith("[")) {
    return parseJSON(value, fieldName);
  }
  return parseCsv(value);
};

const toBool = (value) => value === true || value === "true" || value === "1";

const validateObjectId = (id, fieldName = "id") => {
  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(httpStatus.BAD_REQUEST, `Invalid ${fieldName}`);
  }
};

const buildFilter = (query = {}, { skipType = false, skipBrand = false } = {}) => {
  const {
    collection = "all",
    search,
    fragranceType,
    brand,
    minPrice,
    maxPrice,
    bestSeller,
    isNew,
    comingSoon,
    featuredFor,
    ids,
  } = query;

  if (!(collection in COLLECTION_FILTERS)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid collection");
  }

  const and = [{ isActive: true }, COLLECTION_FILTERS[collection]];

  // coming soon items are only listed when asked for
  and.push({ comingSoon: toBool(comingSoon) });

  if (search?.trim()) {
    const rx = new RegExp(escapeRegex(search.trim()), "i");
    and.push({ $or: [{ name: rx }, { brandName: rx }] });
  }

  if (!skipType) {
    const types = parseCsv(fragranceType);
    if (types.length) and.push({ fragranceType: { $in: types } });
  }

  if (!skipBrand) {
    const brands = parseCsv(brand);
    if (brands.length) and.push({ brandSlug: { $in: brands } });
  }

  const min = minPrice !== undefined && minPrice !== "" ? Number(minPrice) : null;
  const max = maxPrice !== undefined && maxPrice !== "" ? Number(maxPrice) : null;

  if ((min !== null && Number.isNaN(min)) || (max !== null && Number.isNaN(max))) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid price range");
  }

  if (min !== null || max !== null) {
    const price = {};
    if (min !== null) price.$gte = min;
    if (max !== null) price.$lte = max;
    and.push({ price });
  }

  // used by the guest wishlist page: /product?ids=id1,id2
  const idList = parseCsv(ids).filter((id) => mongoose.Types.ObjectId.isValid(id));
  if (ids !== undefined) and.push({ _id: { $in: idList } });

  if (toBool(bestSeller)) and.push({ isBestSeller: true });
  if (toBool(isNew)) and.push({ isNewArrival: true });
  if (["men", "women"].includes(featuredFor)) and.push({ featuredFor });

  return { $and: and };
};

const uniqueSlug = async (base, ignoreId = null) => {
  let slug = base;
  let i = 2;

  while (
    await Product.exists({
      slug,
      ...(ignoreId && { _id: { $ne: ignoreId } }),
    })
  ) {
    slug = `${base}-${i++}`;
  }

  return slug;
};

const uploadImages = async (files = []) => {
  const images = [];
  for (const file of files) {
    const upload = await uploadOnCloudinary(file.buffer);
    images.push({ public_id: upload.public_id, url: upload.secure_url });
  }
  return images;
};

// images that already live somewhere else (no Cloudinary needed)
const addImageUrls = (product, value) => {
  const urls = parseList(value, "imageUrls") || [];
  for (const raw of urls) {
    const url = String(raw).trim();
    if (!/^https?:\/\//i.test(url) && !url.startsWith("/")) {
      throw new AppError(httpStatus.BAD_REQUEST, `Invalid image url: ${url}`);
    }
    if (!product.images.some((img) => img.url === url)) {
      product.images.push({ public_id: "", url });
    }
  }
};

/**
 * =========================
 * PUBLIC
 * =========================
 */
export const getProducts = catchAsync(async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 24, 1), 60);
  const sort = SORTS[req.query.sort] || SORTS.recommended;

  const filter = buildFilter(req.query);

  const [products, total] = await Promise.all([
    Product.find(filter)
      .select(LIST_SELECT)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Product.countDocuments(filter),
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Products fetched successfully",
    data: products,
    meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
  });
});

/**
 * counts for the "Refine your search" sidebar
 */
export const getFacets = catchAsync(async (req, res) => {
  // each facet ignores its own selection so the counts stay useful
  const typeFilter = buildFilter(req.query, { skipType: true });
  const brandFilter = buildFilter(req.query, { skipBrand: true });
  const baseFilter = buildFilter(req.query, { skipType: true, skipBrand: true });

  const [typeCounts, brandCounts, priceRange] = await Promise.all([
    Product.aggregate([
      { $match: typeFilter },
      { $group: { _id: "$fragranceType", count: { $sum: 1 } } },
    ]),
    Product.aggregate([
      { $match: brandFilter },
      {
        $group: {
          _id: "$brandSlug",
          name: { $first: "$brandName" },
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1, name: 1 } },
    ]),
    Product.aggregate([
      { $match: baseFilter },
      {
        $group: {
          _id: null,
          min: { $min: "$price" },
          max: { $max: "$price" },
        },
      },
    ]),
  ]);

  const typeMap = Object.fromEntries(typeCounts.map((t) => [t._id, t.count]));
  const mainTypes = FRAGRANCE_TYPES.filter((t) => t !== "body-spray");
  const types = FRAGRANCE_TYPES.filter(
    (t) => mainTypes.includes(t) || typeMap[t] > 0
  ).map((value) => ({ value, count: typeMap[value] || 0 }));

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Facets fetched successfully",
    data: {
      fragranceTypes: types,
      brands: brandCounts.map((b) => ({
        slug: b._id,
        name: b.name,
        count: b.count,
      })),
      priceRange: {
        min: priceRange[0]?.min || 0,
        max: priceRange[0]?.max || 0,
      },
    },
  });
});

/**
 * everything the landing page needs in a single request
 */
export const getHome = catchAsync(async (req, res) => {
  const base = { isActive: true, comingSoon: false };
  const find = (filter, sort, limit) =>
    Product.find({ ...base, ...filter })
      .select(LIST_SELECT)
      .sort(sort)
      .limit(limit)
      .lean();

  const [
    bestSellers,
    under1000,
    mid,
    over3000,
    attar,
    forHer,
    forHim,
    comingSoon,
    brands,
  ] = await Promise.all([
    find({ isBestSeller: true }, SORTS.recommended, 10),
    find({ price: { $lt: 1000 } }, SORTS.recommended, 6),
    find({ price: { $gte: 1000, $lte: 3000 } }, SORTS.recommended, 6),
    find({ price: { $gt: 3000 } }, SORTS.recommended, 6),
    find(COLLECTION_FILTERS["attar-oils"], SORTS.recommended, 5),
    find({ featuredFor: "women" }, SORTS.recommended, 1),
    find({ featuredFor: "men" }, SORTS.recommended, 1),
    Product.find({ isActive: true, comingSoon: true })
      .select(LIST_SELECT)
      .sort({ sortOrder: 1, createdAt: -1 })
      .limit(4)
      .lean(),
    Brand.find({ isActive: true })
      .sort({ sortOrder: 1, name: 1 })
      .select("name slug logo")
      .lean(),
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Home data fetched successfully",
    data: {
      bestSellers,
      budget: {
        "under-1000": under1000,
        "1000-3000": mid,
        "3000-plus": over3000,
      },
      attar,
      forHer: forHer[0] || null,
      forHim: forHim[0] || null,
      comingSoon,
      brands,
    },
  });
});

export const getProductBySlug = catchAsync(async (req, res) => {
  const { slug } = req.params;

  const product = await Product.findOne({ slug, isActive: true }).lean();

  if (!product) {
    throw new AppError(httpStatus.NOT_FOUND, "Product not found");
  }

  const related = await Product.find({
    _id: { $ne: product._id },
    isActive: true,
    comingSoon: false,
    $or: [
      { genders: { $in: product.genders } },
      { fragranceType: product.fragranceType },
      { brandSlug: product.brandSlug },
    ],
  })
    .select(LIST_SELECT)
    .sort({ isBestSeller: -1, soldCount: -1 })
    .limit(4)
    .lean();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Product fetched successfully",
    data: { product, related },
  });
});

/**
 * =========================
 * ADMIN
 * =========================
 */
const ADMIN_SORTS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  "name-asc": { name: 1 },
  "price-asc": { price: 1 },
  "price-desc": { price: -1 },
  "stock-asc": { stock: 1 },
  "stock-desc": { stock: -1 },
  sold: { soldCount: -1 },
};

export const getAdminProducts = catchAsync(async (req, res) => {
  const page = Math.max(Number(req.query.page) || 1, 1);
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const filter = {};

  if (req.query.search?.trim()) {
    const rx = new RegExp(escapeRegex(req.query.search.trim()), "i");
    filter.$or = [{ name: rx }, { brandName: rx }];
  }

  const { status, stock, brand, fragranceType } = req.query;

  if (status === "active") Object.assign(filter, { isActive: true, comingSoon: false });
  if (status === "inactive") filter.isActive = false;
  if (status === "coming-soon") filter.comingSoon = true;

  if (brand && mongoose.Types.ObjectId.isValid(brand)) filter.brand = brand;
  if (FRAGRANCE_TYPES.includes(fragranceType)) filter.fragranceType = fragranceType;

  if (stock === "out") {
    filter.stock = 0;
    filter.comingSoon = false;
  } else if (stock === "low") {
    const { lowStockThreshold } = await getStoreSettings();
    filter.stock = { $gt: 0, $lte: lowStockThreshold };
    filter.comingSoon = false;
  } else if (stock === "in") {
    filter.stock = { $gt: 0 };
  }

  const sort = ADMIN_SORTS[req.query.sort] || ADMIN_SORTS.newest;

  const [products, total] = await Promise.all([
    Product.find(filter)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Product.countDocuments(filter),
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Products fetched successfully",
    data: products,
    meta: { page, limit, total, totalPage: Math.ceil(total / limit) },
  });
});

// full product (also inactive / coming soon) for the edit form
export const getAdminProductById = catchAsync(async (req, res) => {
  validateObjectId(req.params.id, "product id");

  const product = await Product.findById(req.params.id).lean();
  if (!product) {
    throw new AppError(httpStatus.NOT_FOUND, "Product not found");
  }

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Product fetched successfully",
    data: product,
  });
});

const BULK_FIELDS = ["isActive", "isBestSeller", "isFeatured", "isNewArrival", "comingSoon"];

const cleanIds = (ids) => {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new AppError(httpStatus.BAD_REQUEST, "Select at least one product");
  }
  const valid = ids.filter((id) => mongoose.Types.ObjectId.isValid(id));
  if (valid.length === 0) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid product ids");
  }
  return valid.slice(0, 200);
};

// PATCH /product/admin/bulk  { ids: [], set: { isActive: false } }
export const bulkUpdateProducts = catchAsync(async (req, res) => {
  const ids = cleanIds(req.body.ids);
  const set = {};

  for (const field of BULK_FIELDS) {
    if (req.body.set?.[field] !== undefined) set[field] = toBool(req.body.set[field]);
  }

  if (Object.keys(set).length === 0) {
    throw new AppError(httpStatus.BAD_REQUEST, "Nothing to update");
  }

  const result = await Product.updateMany({ _id: { $in: ids } }, { $set: set });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: `${result.modifiedCount} product(s) updated`,
    data: { modified: result.modifiedCount },
  });
});

// POST /product/admin/bulk-delete  { ids: [] }
export const bulkDeleteProducts = catchAsync(async (req, res) => {
  const ids = cleanIds(req.body.ids);
  const products = await Product.find({ _id: { $in: ids } });

  for (const product of products) {
    for (const img of product.images) await deleteFromCloudinary(img.public_id);
  }

  await Product.deleteMany({ _id: { $in: ids } });
  await Wishlist.updateMany({}, { $pull: { products: { $in: ids } } });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: `${products.length} product(s) deleted`,
    data: { deleted: products.length },
  });
});

// POST /product/:id/duplicate  -> hidden copy the admin can edit
export const duplicateProduct = catchAsync(async (req, res) => {
  validateObjectId(req.params.id, "product id");

  const source = await Product.findById(req.params.id).lean();
  if (!source) throw new AppError(httpStatus.NOT_FOUND, "Product not found");

  const { _id, createdAt, updatedAt, __v, slug, soldCount, ratingAvg, ratingCount, ...rest } =
    source;

  const copy = new Product({
    ...rest,
    name: `${source.name} (Copy)`,
    slug: await uniqueSlug(`${slug}-copy`),
    isActive: false,
    isBestSeller: false,
    isFeatured: false,
    featuredFor: null,
    // keep the pictures but never share a Cloudinary id with the original
    images: (source.images || []).map((img) => ({ public_id: "", url: img.url })),
  });

  await copy.save();

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Product duplicated (hidden until you activate it)",
    data: copy,
  });
});

const applyBody = async (product, body) => {
  const {
    name,
    slug,
    brand,
    genders,
    fragranceType,
    size,
    sizeMl,
    price,
    oldPrice,
    description,
    notes,
    theme,
    stock,
    isBestSeller,
    isFeatured,
    featuredFor,
    isNewArrival,
    comingSoon,
    authentic,
    isActive,
    sortOrder,
  } = body;

  if (name !== undefined) product.name = String(name).trim();

  if (brand !== undefined) {
    validateObjectId(brand, "brand");
    const brandDoc = await Brand.findById(brand);
    if (!brandDoc) throw new AppError(httpStatus.NOT_FOUND, "Brand not found");
    product.brand = brandDoc._id;
    product.brandName = brandDoc.name;
    product.brandSlug = brandDoc.slug;
  }

  const genderList = parseList(genders, "genders");
  if (genderList !== undefined) product.genders = genderList;

  if (fragranceType !== undefined) {
    if (!FRAGRANCE_TYPES.includes(fragranceType)) {
      throw new AppError(
        httpStatus.BAD_REQUEST,
        `fragranceType must be one of: ${FRAGRANCE_TYPES.join(", ")}`
      );
    }
    product.fragranceType = fragranceType;
  }

  if (size !== undefined) product.size = String(size).trim();
  if (sizeMl !== undefined) product.sizeMl = Number(sizeMl) || 0;

  if (price !== undefined) {
    if (Number.isNaN(Number(price)) || Number(price) < 0) {
      throw new AppError(httpStatus.BAD_REQUEST, "Invalid price");
    }
    product.price = Number(price);
  }

  if (oldPrice !== undefined) product.oldPrice = Number(oldPrice) || 0;
  if (description !== undefined) product.description = String(description).trim();

  const parsedNotes = parseJSON(notes, "notes");
  if (parsedNotes) {
    product.notes = {
      top: parsedNotes.top || [],
      heart: parsedNotes.heart || [],
      base: parsedNotes.base || [],
    };
  }

  const parsedTheme = parseJSON(theme, "theme");
  if (parsedTheme) {
    product.theme = {
      primary: parsedTheme.primary || product.theme?.primary,
      secondary: parsedTheme.secondary || product.theme?.secondary,
    };
  }

  if (stock !== undefined) product.stock = Math.max(Number(stock) || 0, 0);
  if (isBestSeller !== undefined) product.isBestSeller = toBool(isBestSeller);
  if (isFeatured !== undefined) product.isFeatured = toBool(isFeatured);
  if (featuredFor !== undefined) {
    product.featuredFor = ["men", "women"].includes(featuredFor)
      ? featuredFor
      : null;
  }
  if (isNewArrival !== undefined) product.isNewArrival = toBool(isNewArrival);
  if (comingSoon !== undefined) product.comingSoon = toBool(comingSoon);
  if (authentic !== undefined) product.authentic = toBool(authentic);
  if (isActive !== undefined) product.isActive = toBool(isActive);
  if (sortOrder !== undefined) product.sortOrder = Number(sortOrder) || 0;

  return slug;
};

export const createProduct = catchAsync(async (req, res) => {
  const { name, brand, fragranceType, price } = req.body;

  if (!name || !brand || !fragranceType || price === undefined) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "name, brand, fragranceType and price are required"
    );
  }

  const product = new Product();
  const customSlug = await applyBody(product, req.body);

  product.slug = await uniqueSlug(
    slugify(customSlug || `${product.brandName} ${product.name}`)
  );

  if (req.files?.length) {
    product.images = await uploadImages(req.files);
  }

  addImageUrls(product, req.body.imageUrls);

  await product.save();

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Product created successfully",
    data: product,
  });
});

export const updateProduct = catchAsync(async (req, res) => {
  const { id } = req.params;
  validateObjectId(id, "product id");

  const product = await Product.findById(id);
  if (!product) {
    throw new AppError(httpStatus.NOT_FOUND, "Product not found");
  }

  const customSlug = await applyBody(product, req.body);

  if (customSlug) {
    product.slug = await uniqueSlug(slugify(customSlug), product._id);
  }

  // images: removeImages = JSON array of public_ids (or urls) to delete,
  // new files / imageUrls are appended
  const removeImages = parseList(req.body.removeImages, "removeImages") || [];
  if (removeImages.length) {
    for (const img of product.images) {
      if (removeImages.includes(img.public_id) || removeImages.includes(img.url)) {
        await deleteFromCloudinary(img.public_id);
      }
    }
    product.images = product.images.filter(
      (img) => !removeImages.includes(img.public_id) && !removeImages.includes(img.url)
    );
  }

  if (req.files?.length) {
    const uploaded = await uploadImages(req.files);
    product.images.push(...uploaded);
  }

  addImageUrls(product, req.body.imageUrls);

  // image order: the admin can send the final order of urls
  const order = parseList(req.body.imageOrder, "imageOrder");
  if (order?.length) {
    const rank = (img) => {
      const i = order.indexOf(img.url);
      return i === -1 ? order.length : i;
    };
    product.images = [...product.images].sort((a, b) => rank(a) - rank(b));
  }

  await product.save();

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Product updated successfully",
    data: product,
  });
});

export const deleteProduct = catchAsync(async (req, res) => {
  const { id } = req.params;
  validateObjectId(id, "product id");

  const product = await Product.findById(id);
  if (!product) {
    throw new AppError(httpStatus.NOT_FOUND, "Product not found");
  }

  for (const img of product.images) await deleteFromCloudinary(img.public_id);

  await Product.findByIdAndDelete(id);
  await Wishlist.updateMany({}, { $pull: { products: product._id } });

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Product deleted successfully",
    data: null,
  });
});
