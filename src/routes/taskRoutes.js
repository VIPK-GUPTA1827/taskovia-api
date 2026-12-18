const express = require("express");
const mongoose = require("mongoose");
const Task = require("../models/Task");
const authMiddleware = require("../middleware/authMiddleware");
const { parseTaskQuery, VALID_STATUSES } = require("../utils/taskQuery");

const router = express.Router();

const validateTaskId = (req, res, next) => {
  if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
    return res.status(400).json({ message: "Invalid task ID" });
  }
  return next();
};

router.use(authMiddleware);

router.post("/", async (req, res) => {
  try {
    const { title, description, status } = req.body || {};

    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ message: "Title is required" });
    }

    if (title.trim().length > 120) {
      return res.status(400).json({
        message: "Title must not exceed 120 characters",
      });
    }

    if (status !== undefined && !VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        message: "Status must be pending or done",
      });
    }

    if (description !== undefined && typeof description !== "string") {
      return res.status(400).json({
        message: "Description must be a string",
      });
    }

    if (description && description.trim().length > 1000) {
      return res.status(400).json({
        message: "Description must not exceed 1000 characters",
      });
    }

    const task = await Task.create({
      title: title.trim(),
      description: description ? description.trim() : "",
      status: status || "pending",
      owner: req.user._id,
    });

    return res.status(201).json({ task });
  } catch (error) {
    console.error("Create task error:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
});

router.get("/", async (req, res) => {
  try {
    const parsed = parseTaskQuery(req.query);
    if (parsed.error) {
      return res.status(400).json({ message: parsed.error });
    }

    const { page, limit, filter } = parsed;
    const queryFilter = { ...filter, owner: req.user._id };

    const [tasks, total] = await Promise.all([
      Task.find(queryFilter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Task.countDocuments(queryFilter),
    ]);

    return res.status(200).json({
      tasks,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error("Get tasks error:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
});

router.get("/:id", validateTaskId, async (req, res) => {
  try {
    const task = await Task.findOne({
      _id: req.params.id,
      owner: req.user._id,
    });

    if (!task) {
      return res.status(404).json({ message: "Task not found" });
    }

    return res.status(200).json({ task });
  } catch (error) {
    console.error("Get task by ID error:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
});

const updateTaskHandler = async (req, res) => {
  try {
    const { title, description, status } = req.body || {};
    const updates = {};

    if (title !== undefined) {
      if (typeof title !== "string" || !title.trim()) {
        return res.status(400).json({ message: "Title cannot be empty" });
      }
      if (title.trim().length > 120) {
        return res.status(400).json({
          message: "Title must not exceed 120 characters",
        });
      }
      updates.title = title.trim();
    }

    if (description !== undefined) {
      if (typeof description !== "string") {
        return res.status(400).json({
          message: "Description must be a string",
        });
      }
      if (description.trim().length > 1000) {
        return res.status(400).json({
          message: "Description must not exceed 1000 characters",
        });
      }
      updates.description = description.trim();
    }

    if (status !== undefined) {
      if (!VALID_STATUSES.includes(status)) {
        return res.status(400).json({
          message: "Status must be pending or done",
        });
      }
      updates.status = status;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        message: "No valid fields provided to update",
      });
    }

    const task = await Task.findOneAndUpdate(
      { _id: req.params.id, owner: req.user._id },
      updates,
      { new: true, runValidators: true }
    );

    if (!task) {
      return res.status(404).json({ message: "Task not found" });
    }

    return res.status(200).json({ task });
  } catch (error) {
    console.error("Update task error:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
};

router.put("/:id", validateTaskId, updateTaskHandler);
router.patch("/:id", validateTaskId, updateTaskHandler);

router.delete("/:id", validateTaskId, async (req, res) => {
  try {

    const task = await Task.findOneAndDelete({
      _id: req.params.id,
      owner: req.user._id,
    });

    if (!task) {
      return res.status(404).json({ message: "Task not found" });
    }

    return res.status(200).json({ message: "Task deleted" });
  } catch (error) {
    console.error("Delete task error:", error.message);
    return res.status(500).json({ message: "Internal server error" });
  }
});

module.exports = router;
