import "dotenv/config";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import cookieParser from "cookie-parser";
import router from "./mainroute/index.js";
import { createServer } from "http";
import globalErrorHandler from "./middleware/globalErrorHandler.js";
import notFound from "./middleware/notFound.js";

const app = express();

app.set("trust proxy", true);

const server = createServer(app);

// ---------------------------------------------------------------
// CORS
// CLIENT_URL = comma separated list of frontend origins, e.g.
//   https://perfume-shop-frontend-five.vercel.app,https://mydomain.com
// A trailing slash or different letter case is ignored.
// ---------------------------------------------------------------
const normalize = (url) => String(url || "").trim().replace(/\/+$/, "").toLowerCase();

const allowAll = !process.env.CLIENT_URL || process.env.CLIENT_URL.trim() === "*";

const allowedOrigins = new Set([
  ...(allowAll ? [] : process.env.CLIENT_URL.split(",").map(normalize).filter(Boolean)),
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

const corsOptions = {
  origin(origin, callback) {
    // no Origin header = server to server / curl / health checks
    if (!origin || allowAll || allowedOrigins.has(normalize(origin))) {
      return callback(null, true);
    }
    console.warn(`CORS blocked origin: ${origin}`);
    return callback(null, false);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  optionsSuccessStatus: 204,
};

app.use(cors(corsOptions));
app.options(/.*/, cors(corsOptions)); // answer every preflight request

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use("/public", express.static("public"));

// Mount the main router
app.use("/api/v1", router);

// Basic route for testing
app.get("/", (req, res) => {
  res.send("Server is running...!!");
});

app.use(notFound);
app.use(globalErrorHandler);

const PORT = process.env.PORT || 5000;
server.listen(PORT, async () => {
  console.log(`Server is running on port ${PORT}`);

  try {
    await mongoose.connect(process.env.MONGO_DB_URL);
    console.log("MongoDB connected");
  } catch (err) {
    console.error("MongoDB connection error:", err);
    process.exit(1);
  }
});
