const XSS_PATTERN =
  /<\/?(script|iframe|object|embed|svg|img|style|link|meta|base|form)\b[^>]*>|javascript\s*:|on\w+\s*=/i;
const MAX_NESTING_DEPTH = 10;

const inspectInput = (value, depth = 0, skipXss = false) => {
  if (depth > MAX_NESTING_DEPTH) {
    return "TOO_DEEP";
  }

  if (typeof value === "string") {
    if (!skipXss && XSS_PATTERN.test(value)) {
      return "UNSAFE";
    }
    return null;
  }

  if (Array.isArray(value)) {
    for (const item of value) {
      const issue = inspectInput(item, depth + 1, skipXss);
      if (issue) return issue;
    }
    return null;
  }

  if (value && typeof value === "object") {
    for (const key of Object.keys(value)) {
      if (key.startsWith("$") || key.includes(".")) {
        return "UNSAFE";
      }
      const isPasswordField = key === "password";
      const issue = inspectInput(value[key], depth + 1, skipXss || isPasswordField);
      if (issue) return issue;
    }
  }

  return null;
};

const inputSecurity = (req, res, next) => {
  const issue = inspectInput(req.body) || inspectInput(req.query);

  if (issue === "TOO_DEEP") {
    return res.status(400).json({
      message: `Request data is nested too deeply (max ${MAX_NESTING_DEPTH} levels)`,
    });
  }

  if (issue === "UNSAFE") {
    return res.status(400).json({
      message: "Invalid or unsafe characters in request",
    });
  }

  return next();
};

module.exports = inputSecurity;
