require("dotenv").config();
const mongoose = require("mongoose");
const app = require("./app");
const connectDB = require("./config/db");

const rawPort = process.env.PORT !== undefined ? String(process.env.PORT).trim() : "";
let PORT = 5000;

if (rawPort !== "") {
  if (!/^\d+$/.test(rawPort)) {
    console.error("Startup failed: PORT must be a number between 1 and 65535");
    process.exit(1);
  }
  PORT = Number(rawPort);
  if (PORT < 1 || PORT > 65535) {
    console.error("Startup failed: PORT must be between 1 and 65535");
    process.exit(1);
  }
}

const jwtSecret = process.env.JWT_SECRET;
if (!jwtSecret || jwtSecret.length < 32) {
  console.error("Startup failed: JWT_SECRET must be at least 32 characters long");
  process.exit(1);
}

const startServer = async () => {
  const connected = await connectDB();
  if (!connected) {
    console.error("Startup failed: Database connection required");
    process.exit(1);
  }

  const server = app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.error(`Startup failed: Port ${PORT} is already in use`);
    } else if (err.code === "EACCES") {
      console.error(`Startup failed: Permission denied to use port ${PORT}`);
    } else {
      console.error("Server failed to start:", err.message);
    }
    process.exit(1);
  });

  let isShuttingDown = false;
  const shutdown = (signal) => {
    if (isShuttingDown) return;
    isShuttingDown = true;

    console.log(`Received ${signal}. Shutting down gracefully...`);
    const forceTimer = setTimeout(() => {
      console.error("Forced shutdown after timeout");
      process.exit(1);
    }, 10000);
    forceTimer.unref();

    server.close(async () => {
      try {
        await mongoose.connection.close();
        console.log("MongoDB connection closed");
        process.exit(0);
      } catch (err) {
        console.error("Error closing MongoDB connection:", err.message);
        process.exit(1);
      }
    });
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
};

startServer();
