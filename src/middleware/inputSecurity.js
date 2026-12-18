const XSS_PATTERN = /<[^>]+>|javascript\s*:|on\w+\s*=/i;

const hasUnsafeInput = (value) => {
  if (typeof value === "string") {
    return XSS_PATTERN.test(value);
  }

  if (Array.isArray(value)) {
    return value.some(hasUnsafeInput);
  }

  if (value && typeof value === "object") {
    for (const key of Object.keys(value)) {
      if (key.startsWith("$") || key.includes(".")) {
        return true;
      }
      if (hasUnsafeInput(value[key])) {
        return true;
      }
    }
  }

  return false;
};

const inputSecurity = (req, res, next) => {
  if (
    hasUnsafeInput(req.body) ||
    hasUnsafeInput(req.query) ||
    hasUnsafeInput(req.params)
  ) {
    return res.status(400).json({
      message: "Invalid or unsafe characters in request",
    });
  }
  return next();
};

module.exports = inputSecurity;
