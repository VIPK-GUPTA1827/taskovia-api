const jwt = require("jsonwebtoken");
const User = require("../models/User");

const authMiddleware = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  const parts =
    typeof authHeader === "string" ? authHeader.trim().split(/\s+/) : [];
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer" || !parts[1]) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  const token = parts[1];

  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    console.error("Auth error: JWT_SECRET is missing or too short");
    return res.status(500).json({ message: "Internal server error" });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, secret, { algorithms: ["HS256"] });
  } catch (error) {
    return res.status(401).json({ message: "Unauthorized" });
  }

  try {
    const user = await User.findById(decoded.id);
    if (!user || decoded.tokenVersion !== user.tokenVersion) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    req.user = user;
    return next();
  } catch (dbError) {
    console.error("Auth DB error:", dbError.message);
    return res.status(500).json({ message: "Internal server error" });
  }
};

module.exports = authMiddleware;
