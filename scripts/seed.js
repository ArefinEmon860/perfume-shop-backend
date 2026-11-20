import "dotenv/config";
import mongoose from "mongoose";
import Brand from "../model/brand.model.js";
import Product from "../model/product.model.js";
import User from "../model/user.model.js";
import { slugify } from "../utils/commonMethod.js";

/**
 * Usage:
 *   npm run seed          -> adds missing brands/products + admin user
 *   npm run seed:fresh    -> wipes brands & products first
 *
 * Product photos are not included. The storefront draws a bottle from `theme`
 * until you upload real images (admin API: PUT /api/v1/product/:id, field "images").
 */

const BRANDS = [
  "Rasasi",
  "Lattafa",
  "Khadlaj",
  "Ajmal",
  "Al Rehab",
  "Armaf",
  "Rayhaan",
  "Swiss Arabian",
  "Maison Asrar",
  "Riiffs",
  "Ard Al Zaafaran",
  "Euro Valley",
  "Carolina Herrera",
  "Azha Perfumes",
];

const T = {
  EDP: "eau-de-parfum",
  EDT: "eau-de-toilette",
  EXT: "extrait-de-parfum",
  ATTAR: "attar",
  OIL: "perfume-oil",
  SPRAY: "body-spray",
};

// [brand, name, type, genders, size, sizeMl, price, oldPrice, theme[primary, secondary], flags, notes]
const PRODUCTS = [
  ["Al Rehab", "Black Horse Concentrated Perfume", T.ATTAR, ["men"], "6 ml", 6, 290, 350, ["#111111", "#d8d8d8"], { isBestSeller: true }, { top: ["Bergamot"], heart: ["Amber", "Leather"], base: ["Musk", "Oud"] }, "al-rehab-black-horse"],
  ["Euro Valley", "Musk Rijali Concentrated Oil", T.OIL, ["men", "women"], "Set", 0, 450, 600, ["#f4f4f1", "#b3262b"], {}, { top: ["Aldehydes"], heart: ["White Musk"], base: ["Sandalwood"] }, "euro-valley-musk-rijali"],
  ["Al Rehab", "Choco Musk Marshmallow EDP", T.EDP, ["men", "women"], "50 ml", 50, 890, 1100, ["#f1b5bd", "#6b3b2a"], {}, { top: ["Cocoa"], heart: ["Marshmallow", "Vanilla"], base: ["Musk"] }, "al-rehab-choco-musk"],
  ["Rasasi", "Hawas for Him EDP", T.EDP, ["men"], "100 ml", 100, 6900, 8200, ["#6f77b5", "#2b2d3f"], { isBestSeller: true, isFeatured: true, featuredFor: "men" }, { top: ["Apple", "Bergamot", "Lemon"], heart: ["Cinnamon", "Plum"], base: ["Ambergris", "Musk", "Woody notes"] }, "rasasi-hawas"],
  ["Rasasi", "Hawas Black for Him EDP", T.EDP, ["men"], "100 ml", 100, 7500, 8900, ["#15151a", "#8e8e9a"], { isBestSeller: true }, { top: ["Black Pepper", "Bergamot"], heart: ["Cardamom", "Leather"], base: ["Amber", "Patchouli"] }, "rasasi-hawas-black"],
  ["Lattafa", "Jasoor EDP", T.EDP, ["men"], "100 ml", 100, 2100, 2600, ["#c9a24b", "#101010"], { isBestSeller: true }, { top: ["Citrus", "Mint"], heart: ["Lavender", "Geranium"], base: ["Woody notes", "Musk"] }, "lattafa-jasoor"],
  ["Khadlaj", "Island Dreams Extrait de Parfum", T.EXT, ["men", "women"], "100 ml", 100, 2750, 3300, ["#0c3b5c", "#e4c35a"], { isBestSeller: true }, { top: ["Sea Notes", "Grapefruit"], heart: ["Jasmine", "Lavender"], base: ["Ambroxan", "Musk"] }, "khadlaj-island-dreams"],
  ["Khadlaj", "Karus Gold Amber EDP", T.EDP, ["men"], "100 ml", 100, 2900, 3400, ["#6b5a2f", "#e7c66a"], { isBestSeller: true }, { top: ["Saffron"], heart: ["Amber", "Rose"], base: ["Oud", "Vanilla"] }, "khadlaj-karus-gold"],
  ["Ajmal", "Concentrated Perfume Oil", T.OIL, ["men"], "12 ml", 12, 2450, 2900, ["#d9a63f", "#f4efe2"], {}, { top: ["Bergamot"], heart: ["Rose", "Oud"], base: ["Amber", "Musk"] }, "ajmal-concentrated-perfume-oil"],
  ["Maison Asrar", "Vanilla Voyage EDP", T.EDP, ["men", "women"], "100 ml", 100, 2350, 2900, ["#d78a2b", "#b9ab7e"], {}, { top: ["Pear"], heart: ["Vanilla Orchid"], base: ["Tonka", "Caramel"] }, "maison-asrar-vanilla-voyage"],
  ["Rayhaan", "Amazonica EDP", T.EDP, ["men"], "100 ml", 100, 2650, 3200, ["#1d8a2d", "#e4c92c"], {}, { top: ["Green Apple", "Mint"], heart: ["Pineapple", "Birch"], base: ["Musk", "Oakmoss"] }, "rayhaan-amazonica"],
  ["Rayhaan", "Vantage EDP", T.EDP, ["men"], "100 ml", 100, 2450, 2900, ["#c4621f", "#7a2d0f"], {}, { top: ["Orange"], heart: ["Cinnamon", "Iris"], base: ["Amber"] }, "rayhaan-vantage"],
  ["Swiss Arabian", "Shaghaf Amber Infusion EDP", T.EDP, ["men", "women"], "100 ml", 100, 2850, 3500, ["#3b2418", "#e0b45a"], {}, { top: ["Cardamom"], heart: ["Amber", "Leather"], base: ["Woody notes", "Musk"] }, "swiss-arabian-shaghaf-amber"],
  ["Lattafa", "Qaed Al Fursan EDP", T.EDP, ["men"], "100 ml", 100, 2400, 3000, ["#1c1b1a", "#d8b45a"], {}, { top: ["Pineapple", "Saffron"], heart: ["Jasmine", "Rose"], base: ["Amber", "Sandalwood"] }, "lattafa-qaed-al-fursan"],
  ["Armaf", "Club de Nuit Intense Man EDT", T.EDT, ["men"], "105 ml", 105, 5400, 6500, ["#1f2a44", "#b8c2d8"], {}, { top: ["Lemon", "Pineapple", "Bergamot"], heart: ["Birch", "Rose", "Jasmine"], base: ["Musk", "Ambergris", "Vanilla"] }, "armaf-club-de-nuit-intense"],
  ["Rasasi", "Hawas Ice EDP", T.EDP, ["men"], "100 ml", 100, 6700, 7900, ["#7fb8da", "#dfeef7"], {}, { top: ["Citrus", "Mint"], heart: ["Apple", "Cinnamon"], base: ["Ambergris", "Musk"] }, "rasasi-hawas-ice"],
  ["Khadlaj", "Noir Intense EDP", T.EDP, ["men"], "100 ml", 100, 2200, 2700, ["#1a1a22", "#9a7d3a"], {}, { top: ["Bergamot", "Pepper"], heart: ["Vetiver"], base: ["Oud", "Tobacco"] }, "khadlaj-noir-intense"],
  ["Ard Al Zaafaran", "Amal EDP", T.EDP, ["women"], "100 ml", 100, 1450, 1900, ["#b02a45", "#1b2250"], {}, { top: ["Berries"], heart: ["Rose", "Peony"], base: ["Musk", "Vanilla"] }, "ard-al-zaafaran-amal"],
  ["Khadlaj", "Muse EDP", T.EDP, ["women"], "100 ml", 100, 2300, 2800, ["#e9c46a", "#f1b5bd"], { isFeatured: true, featuredFor: "women" }, { top: ["Mandarin", "Pear"], heart: ["Jasmine", "Peach"], base: ["Vanilla", "Musk"] }, "khadlaj-muse"],
  ["Khadlaj", "Rose Bloom EDP", T.EDP, ["women"], "100 ml", 100, 2150, 2600, ["#e8a1b0", "#7a2740"], {}, { top: ["Lychee"], heart: ["Damask Rose"], base: ["Musk", "Amber"] }, "khadlaj-rose-bloom"],
  ["Al Rehab", "Dazzle EDP", T.EDP, ["women"], "50 ml", 50, 1250, 1550, ["#d9c3f0", "#8c5fc2"], {}, { top: ["Pink Pepper"], heart: ["Freesia"], base: ["Sandalwood"] }, "al-rehab-dazzle"],
  ["Riiffs", "Taif Extrait de Parfum", T.EXT, ["women"], "100 ml", 100, 3200, 3800, ["#e5d29b", "#6aa6a1"], {}, { top: ["Saffron"], heart: ["Taif Rose"], base: ["Oud", "Amber"] }, "riiffs-taif"],
  ["Carolina Herrera", "CH EDT", T.EDT, ["women"], "100 ml", 100, 7200, 8500, ["#b3202a", "#f3f3f3"], {}, { top: ["Bergamot"], heart: ["Tuberose"], base: ["Musk"] }, "carolina-herrera-ch"],
  // minis & travel
  ["Rasasi", "Hawas for Him Travel 20 ml", T.EDP, ["men"], "20 ml", 20, 1450, 1700, ["#6f77b5", "#2b2d3f"], {}, { top: ["Apple"], heart: ["Cinnamon"], base: ["Musk"] }, "rasasi-hawas-travel"],
  ["Khadlaj", "Muse Travel Spray 30 ml", T.EDP, ["women"], "30 ml", 30, 1250, 1500, ["#e9c46a", "#f1b5bd"], {}, { top: ["Mandarin"], heart: ["Jasmine"], base: ["Vanilla"] }, "khadlaj-muse-travel"],
  // body sprays
  ["Rasasi", "Hawas Body Spray", T.SPRAY, ["men"], "200 ml", 200, 1150, 1400, ["#14214d", "#c9a45c"], {}, {}, "rasasi-hawas-body-spray"],
  ["Lattafa", "Jasoor Body Spray", T.SPRAY, ["men"], "200 ml", 200, 1050, 1300, ["#1a1a1a", "#c9a24b"], {}, {}, "lattafa-jasoor-body-spray"],
  ["Khadlaj", "Muse Body Mist", T.SPRAY, ["women"], "250 ml", 250, 1190, 1450, ["#e7a9b8", "#c9a45c"], {}, {}, "khadlaj-muse-body-mist"],
];

const COMING_SOON = [
  ["Lattafa", "Khamrah Mira", T.EDP, ["men", "women"], "100 ml", 100, ["#b5651d", "#f0c27b"], "Coming soon"],
  ["Azha Perfumes", "Azha Perfumes, Dubai", T.EDP, ["men", "women"], "100 ml", 100, ["#2b1d12", "#d9b36b"], "New house · Coming soon"],
];

const DESCRIPTIONS = {
  "eau-de-parfum": "A rich, long-lasting eau de parfum with Arabian depth. Authentic, sealed and delivered to your door.",
  "eau-de-toilette": "A fresher, lighter eau de toilette made for everyday wear. Authentic and delivered to your door.",
  "extrait-de-parfum": "A high-concentration extrait de parfum that stays close to the skin for hours. Authentic and delivered to your door.",
  attar: "A concentrated, alcohol-free perfume oil. Roll on pulse points for a close, lasting scent.",
  "perfume-oil": "A concentrated perfume oil, worn close and long-lasting. Authentic and delivered to your door.",
  "body-spray": "A light everyday body spray for a clean finishing touch after your fragrance.",
};

const run = async () => {
  await mongoose.connect(process.env.MONGO_DB_URL);
  console.log("MongoDB connected");

  if (process.argv.includes("--fresh")) {
    await Product.deleteMany({});
    await Brand.deleteMany({});
    console.log("Cleared products and brands");
  }

  // brands
  const brandMap = {};
  for (const [index, name] of BRANDS.entries()) {
    const brand = await Brand.findOneAndUpdate(
      { slug: slugify(name) },
      { name, slug: slugify(name), sortOrder: index, isActive: true },
      { upsert: true, new: true }
    );
    brandMap[name] = brand;
  }

  // products
  let created = 0;
  for (const [index, row] of PRODUCTS.entries()) {
    const [brandName, name, type, genders, size, sizeMl, price, oldPrice, theme, flags, notes, slug] = row;
    const brand = brandMap[brandName];

    const exists = await Product.exists({ slug });
    if (exists) continue;

    await Product.create({
      name,
      slug,
      brand: brand._id,
      brandName: brand.name,
      brandSlug: brand.slug,
      genders,
      fragranceType: type,
      size,
      sizeMl,
      price,
      oldPrice,
      description: DESCRIPTIONS[type],
      notes,
      theme: { primary: theme[0], secondary: theme[1] },
      stock: 40,
      soldCount: Math.max(5, 80 - index * 2),
      sortOrder: index,
      ratingAvg: 4.5,
      ratingCount: 0,
      ...flags,
    });
    created++;
  }

  for (const [index, row] of COMING_SOON.entries()) {
    const [brandName, name, type, genders, size, sizeMl, theme] = row;
    const brand = brandMap[brandName];
    const slug = slugify(`${brandName} ${name}`);

    if (await Product.exists({ slug })) continue;

    await Product.create({
      name,
      slug,
      brand: brand._id,
      brandName: brand.name,
      brandSlug: brand.slug,
      genders,
      fragranceType: type,
      size,
      sizeMl,
      price: 0,
      description: "Arriving soon.",
      theme: { primary: theme[0], secondary: theme[1] },
      stock: 0,
      comingSoon: true,
      isNewArrival: true,
      sortOrder: index,
    });
    created++;
  }

  console.log(`Brands: ${BRANDS.length} | Products created: ${created}`);

  // admin user
  const { ADMIN_NAME, ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_PHONE } = process.env;
  if (ADMIN_EMAIL && ADMIN_PASSWORD) {
    const email = ADMIN_EMAIL.toLowerCase().trim();
    const existing = await User.findOne({ email });

    if (!existing) {
      await User.create({
        name: ADMIN_NAME || "Shop Admin",
        email,
        password: ADMIN_PASSWORD,
        phoneNumber: ADMIN_PHONE || "01700000000",
        role: "admin",
        isEmailVerified: true,
      });
      console.log(`Admin created: ${email}`);
    } else {
      console.log(`Admin already exists: ${email}`);
    }
  } else {
    console.log("ADMIN_EMAIL / ADMIN_PASSWORD not set - admin skipped");
  }

  await mongoose.disconnect();
  console.log("Done");
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
