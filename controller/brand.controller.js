import mongoose from "mongoose";
import httpStatus from "http-status";
import catchAsync from "../utils/catchAsync.js";
import AppError from "../errors/AppError.js";
import sendResponse from "../utils/sendResponse.js";
import {
  slugify,
  uploadOnCloudinary,
  deleteFromCloudinary,
} from "../utils/commonMethod.js";
import Brand from "../model/brand.model.js";
import Product from "../model/product.model.js";

export const getAllBrands = catchAsync(async (req, res) => {
  const brands = await Brand.aggregate([
    { $match: { isActive: true } },
    {
      $lookup: {
        from: "products",
        let: { brandId: "$_id" },
        pipeline: [
          {
            $match: {
              $expr: { $eq: ["$brand", "$$brandId"] },
              isActive: true,
              comingSoon: false,
            },
          },
          { $sort: { isBestSeller: -1, soldCount: -1, sortOrder: 1 } },
          {
            $group: {
              _id: null,
              count: { $sum: 1 },
              // the best-selling product represents the brand on the brands page
              cover: {
                $first: {
                  name: "$name",
                  slug: "$slug",
                  fragranceType: "$fragranceType",
                  theme: "$theme",
                  image: { $arrayElemAt: ["$images.url", 0] },
                },
              },
            },
          },
        ],
        as: "stats",
      },
    },
    {
      $addFields: {
        productCount: { $ifNull: [{ $first: "$stats.count" }, 0] },
        cover: { $first: "$stats.cover" },
      },
    },
    { $project: { stats: 0, __v: 0 } },
    { $sort: { sortOrder: 1, name: 1 } },
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Brands fetched successfully",
    data: brands,
  });
});

// admin: every brand (also hidden ones) with its product count
export const getAdminBrands = catchAsync(async (req, res) => {
  const brands = await Brand.aggregate([
    {
      $lookup: {
        from: "products",
        localField: "_id",
        foreignField: "brand",
        as: "products",
      },
    },
    { $addFields: { productCount: { $size: "$products" } } },
    { $project: { products: 0, __v: 0 } },
    { $sort: { sortOrder: 1, name: 1 } },
  ]);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Brands fetched successfully",
    data: brands,
  });
});

export const createBrand = catchAsync(async (req, res) => {
  const { name, description, sortOrder } = req.body;

  if (!name?.trim()) {
    throw new AppError(httpStatus.BAD_REQUEST, "Brand name is required");
  }

  let logo = { public_id: "", url: "" };

  if (req.file) {
    const upload = await uploadOnCloudinary(req.file.buffer);
    logo = { public_id: upload.public_id, url: upload.secure_url };
  }

  const brand = await Brand.create({
    name: name.trim(),
    slug: slugify(name),
    description,
    sortOrder: Number(sortOrder) || 0,
    logo,
  });

  sendResponse(res, {
    statusCode: httpStatus.CREATED,
    success: true,
    message: "Brand created successfully",
    data: brand,
  });
});

export const updateBrand = catchAsync(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid brand id");
  }

  const brand = await Brand.findById(id);
  if (!brand) {
    throw new AppError(httpStatus.NOT_FOUND, "Brand not found");
  }

  const { name, description, sortOrder, isActive } = req.body;

  if (name?.trim()) {
    brand.name = name.trim();
    brand.slug = slugify(name);
  }
  if (description !== undefined) brand.description = description;
  if (sortOrder !== undefined) brand.sortOrder = Number(sortOrder) || 0;
  if (isActive !== undefined) {
    brand.isActive = isActive === true || isActive === "true";
  }

  if (req.file) {
    const upload = await uploadOnCloudinary(req.file.buffer);
    await deleteFromCloudinary(brand.logo?.public_id);
    brand.logo = { public_id: upload.public_id, url: upload.secure_url };
  } else if (req.body.removeLogo === true || req.body.removeLogo === "true") {
    await deleteFromCloudinary(brand.logo?.public_id);
    brand.logo = { public_id: "", url: "" };
  }

  await brand.save();

  // keep denormalized product fields in sync
  await Product.updateMany(
    { brand: brand._id },
    { brandName: brand.name, brandSlug: brand.slug }
  );

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Brand updated successfully",
    data: brand,
  });
});

export const deleteBrand = catchAsync(async (req, res) => {
  const { id } = req.params;

  if (!mongoose.Types.ObjectId.isValid(id)) {
    throw new AppError(httpStatus.BAD_REQUEST, "Invalid brand id");
  }

  const inUse = await Product.exists({ brand: id });
  if (inUse) {
    throw new AppError(
      httpStatus.BAD_REQUEST,
      "This brand still has products. Remove or move them first."
    );
  }

  const brand = await Brand.findByIdAndDelete(id);
  if (!brand) {
    throw new AppError(httpStatus.NOT_FOUND, "Brand not found");
  }
  await deleteFromCloudinary(brand.logo?.public_id);

  sendResponse(res, {
    statusCode: httpStatus.OK,
    success: true,
    message: "Brand deleted successfully",
    data: null,
  });
});
