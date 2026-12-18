const express = require("express");
const Task = require("../models/Task");
const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");

const router = express.Router();

router.use(authMiddleware, adminMiddleware);

router.get("/tasks", async (req, res) => {
  try {
    const tasks = await Task.find()
      .populate("owner", "name email")
      .sort({ createdAt: -1 });

    return res.status(200).json({ tasks });
  } catch (error) {
    console.error("Admin get tasks error:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
});

module.exports = router;
