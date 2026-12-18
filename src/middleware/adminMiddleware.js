const adminMiddleware = (req, res, next) => {
  if (!req.user || req.user.role !== "admin") {
    return res.status(403).json({
      message: "Access denied. This route is for admins only.",
    });
  }
  return next();
};

module.exports = adminMiddleware;
