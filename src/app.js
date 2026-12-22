const express = require("express");
const mongoose = require("mongoose");
const helmet = require("helmet");
const cors = require("cors");
const requestLogger = require("./middleware/requestLogger");
const inputSecurity = require("./middleware/inputSecurity");
const {
  loginLimiter,
  signupLimiter,
  changePasswordLimiter,
} = require("./middleware/rateLimiters");
const authRoutes = require("./routes/authRoutes");
const taskRoutes = require("./routes/taskRoutes");
const adminRoutes = require("./routes/adminRoutes");

const app = express();

app.disable("x-powered-by");
app.use(requestLogger);
app.use(helmet());
app.use(
  cors({
    origin: (origin, callback) => {
      if (
        !origin ||
        /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
      ) {
        return callback(null, true);
      }
      return callback(new Error("CORS_NOT_ALLOWED"));
    },
  })
);
app.post("/api/auth/login", loginLimiter);
app.post("/api/auth/signup", signupLimiter);
app.post("/api/auth/change-password", changePasswordLimiter);
app.use(express.json({ limit: "10kb" }));
app.use(inputSecurity);

app.get("/health", (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      status: "error",
      message: "Database is not connected",
    });
  }
  return res.status(200).json({ status: "ok", database: "connected" });
});

app.get("/health/live", (req, res) => {
  return res.status(200).json({ status: "ok" });
});

app.get("/health/ready", (req, res) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      status: "error",
      message: "Database is not connected",
    });
  }
  return res.status(200).json({ status: "ok" });
});

app.use("/api/auth", authRoutes);
app.use("/api/tasks", taskRoutes);
app.use("/api/admin", adminRoutes);

app.use((req, res) => {
  return res.status(404).json({ message: "Route not found" });
});

app.use((err, req, res, next) => {
  if (err && err.type === "entity.too.large") {
    return res.status(413).json({ message: "Request body too large" });
  }
  if (err && err.type === "entity.parse.failed") {
    return res.status(400).json({ message: "Invalid JSON payload" });
  }
  if (err && err.message === "CORS_NOT_ALLOWED") {
    return res.status(403).json({ message: "Not allowed by CORS" });
  }
  console.error("Unhandled error:", err.message);
  return res.status(500).json({ message: "Internal server error" });
});

module.exports = app;
