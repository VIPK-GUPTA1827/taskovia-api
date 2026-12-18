const requestLogger = (req, res, next) => {
  const start = Date.now();
  const pathOnly = (req.originalUrl || req.url || req.path).split("?")[0];

  res.on("finish", () => {
    const durationMs = Date.now() - start;
    console.log(`${req.method} ${pathOnly} ${res.statusCode} - ${durationMs}ms`);
  });

  return next();
};

module.exports = requestLogger;
