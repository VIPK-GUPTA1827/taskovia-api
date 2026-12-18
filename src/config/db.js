const mongoose = require("mongoose");

const MONGO_URI_REGEX = /^mongodb(\+srv)?:\/\/.+/;
let listenersAttached = false;

const attachConnectionListeners = () => {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on("disconnected", () => {
    console.error("MongoDB disconnected");
  });

  mongoose.connection.on("reconnected", () => {
    console.log("MongoDB reconnected");
  });

  mongoose.connection.on("error", (err) => {
    console.error("MongoDB error:", err.message);
  });
};

const connectDB = async () => {
  const uri =
    typeof process.env.MONGO_URI === "string"
      ? process.env.MONGO_URI.trim()
      : "";

  if (!uri || !MONGO_URI_REGEX.test(uri)) {
    console.error("Startup failed: MONGO_URI is missing or invalid in .env");
    return false;
  }

  mongoose.set("bufferCommands", false);
  attachConnectionListeners();

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log("MongoDB connected successfully");
    return true;
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    return false;
  }
};

module.exports = connectDB;
