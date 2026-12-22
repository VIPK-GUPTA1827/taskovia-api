const XSS_PATTERN =
  /<\/?(script|iframe|object|embed|svg|img|style|link|meta|base|form)\b[^>]*>|javascript\s*:|\bon(click|dblclick|mousedown|mouseup|mouseover|mouseout|mousemove|mouseenter|mouseleave|keydown|keyup|keypress|load|unload|error|abort|focus|blur|change|input|submit|reset|resize|scroll|contextmenu|drag|dragstart|dragend|dragover|dragenter|dragleave|drop|copy|cut|paste|touchstart|touchend|touchmove|pointerdown|pointerup|pointermove|animationstart|animationend|transitionend|toggle|wheel|beforeunload|hashchange|pageshow|pagehide)\s*=/i;
const MAX_NESTING_DEPTH = 10;
const PASSWORD_FIELDS = new Set([
  "password",
  "currentPassword",
  "newPassword",
  "oldPassword",
]);
const BLOCKED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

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
      if (key.startsWith("$") || key.includes(".") || BLOCKED_KEYS.has(key)) {
        return "UNSAFE";
      }
      const isPasswordField = PASSWORD_FIELDS.has(key);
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
