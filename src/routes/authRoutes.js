const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const authMiddleware = require("../middleware/authMiddleware");

const router = express.Router();

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_POLICY_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;
const MAX_PASSWORD_BYTES = 72;
// 12-round dummy bcrypt hash so unknown-email logins still spend bcrypt compare time
const DUMMY_PASSWORD_HASH =
  "$2b$12$C6UzMDM.H6dfI/f/IKxGhu6V6l7bJ8l8xN9O6h1bZ2h1e3uW6K3yG";

const formatUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
});

const isPasswordValid = (password) =>
  typeof password === "string" &&
  PASSWORD_POLICY_REGEX.test(password) &&
  Buffer.byteLength(password, "utf8") <= MAX_PASSWORD_BYTES;

router.post("/signup", async (req, res) => {
  try {
    const { name, email, password } = req.body || {};

    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string"
    ) {
      return res.status(400).json({
        message: "Name, email, and password are required",
      });
    }

    const trimmedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2 || trimmedName.length > 50) {
      return res.status(400).json({
        message: "Name must be between 2 and 50 characters",
      });
    }

    if (normalizedEmail.length > 100 || !EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({
        message: "Please provide a valid email address (max 100 characters)",
      });
    }

    if (!isPasswordValid(password)) {
      return res.status(400).json({
        message:
          "Password must be at least 8 characters (max 72 bytes) with uppercase, lowercase, and a number",
      });
    }

    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(400).json({
        message: "Unable to complete signup. Please check your details.",
      });
    }

    const user = await User.create({
      name: trimmedName,
      email: normalizedEmail,
      password,
    });

    return res.status(201).json({
      message: "Signup successful",
      user: formatUser(user),
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({
        message: "Unable to complete signup. Please check your details.",
      });
    }

    console.error("Signup error:", error.message);
    return res.status(500).json({
      message: "Internal server error",
    });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};

    if (typeof email !== "string" || typeof password !== "string") {
      return res.status(400).json({
        message: "Email and password are required",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (
      !normalizedEmail ||
      normalizedEmail.length > 100 ||
      !EMAIL_REGEX.test(normalizedEmail) ||
      !password ||
      Buffer.byteLength(password, "utf8") > MAX_PASSWORD_BYTES
    ) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const secret = process.env.JWT_SECRET;
    if (!secret || secret.length < 32) {
      console.error("Login error: JWT_SECRET is missing or too short");
      return res.status(500).json({
        message: "Internal server error",
      });
    }

    const user = await User.findOne({ email: normalizedEmail }).select("+password");
    const hashToCompare = user ? user.password : DUMMY_PASSWORD_HASH;
    const isMatch = await bcrypt.compare(password, hashToCompare);

    if (!user || !isMatch) {
      return res.status(401).json({
        message: "Invalid email or password",
      });
    }

    const token = jwt.sign(
      { id: user._id, tokenVersion: user.tokenVersion },
      secret,
      { algorithm: "HS256", expiresIn: "1d" }
    );

    return res.status(200).json({
      message: "Login successful",
      token,
      user: formatUser(user),
    });
  } catch (error) {
    console.error("Login error:", error.message);
    return res.status(500).json({
      message: "Internal server error",
    });
  }
});

router.get("/me", authMiddleware, (req, res) => {
  return res.status(200).json({
    user: formatUser(req.user),
  });
});

router.post("/logout", authMiddleware, async (req, res) => {
  try {
    await User.updateOne(
      { _id: req.user._id },
      { $inc: { tokenVersion: 1 } }
    );
    return res.status(200).json({ message: "Logged out successfully" });
  } catch (error) {
    console.error("Logout error:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
});

router.post("/change-password", authMiddleware, async (req, res) => {
  try {
    const { currentPassword, oldPassword, newPassword } = req.body || {};
    const existingPass =
      typeof currentPassword === "string" ? currentPassword : oldPassword;

    if (typeof existingPass !== "string" || typeof newPassword !== "string") {
      return res.status(400).json({
        message: "Current password and new password are required",
      });
    }

    if (!isPasswordValid(newPassword)) {
      return res.status(400).json({
        message:
          "Password must be at least 8 characters (max 72 bytes) with uppercase, lowercase, and a number",
      });
    }

    const user = await User.findById(req.user._id).select("+password");
    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const isTooLong =
      Buffer.byteLength(existingPass, "utf8") > MAX_PASSWORD_BYTES;
    const isMatch =
      !isTooLong && (await bcrypt.compare(existingPass, user.password));

    if (!isMatch) {
      return res.status(401).json({
        message: "Current password is incorrect",
      });
    }

    user.password = newPassword;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    return res.status(200).json({
      message: "Password changed successfully",
    });
  } catch (error) {
    console.error("Change password error:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
});

module.exports = router;
