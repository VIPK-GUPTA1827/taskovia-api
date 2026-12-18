const express = require("express");
const Task = require("../models/Task");
const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");
const { parseTaskQuery } = require("../utils/taskQuery");

const router = express.Router();

router.use(authMiddleware, adminMiddleware);

router.get("/tasks", async (req, res) => {
  try {
    const parsed = parseTaskQuery(req.query);
    if (parsed.error) {
      return res.status(400).json({ message: parsed.error });
    }

    const { page, limit, filter } = parsed;

    const [tasks, total] = await Promise.all([
      Task.find(filter)
        .populate("owner", "name email")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Task.countDocuments(filter),
    ]);

    return res.status(200).json({
      tasks,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("Admin get tasks error:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
});

module.exports = router;
