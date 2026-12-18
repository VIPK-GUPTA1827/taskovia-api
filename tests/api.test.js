require("dotenv").config();
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const app = require("../src/app");
const User = require("../src/models/User");
const Task = require("../src/models/Task");

jest.setTimeout(30000);

const getTestDbUri = () => {
  const baseUri = process.env.MONGO_URI;
  if (!baseUri) {
    throw new Error("MONGO_URI must be set in .env to run tests");
  }
  const url = new URL(baseUri);
  url.pathname = "/taskovia_test";
  return url.toString();
};

describe("Taskovia API", () => {
  const password = "TestPassword123";
  let userAEmail;
  let userBEmail;
  let adminEmail;
  let tokenA;
  let tokenB;
  let adminToken;
  let taskBId;

  beforeAll(async () => {
    await mongoose.connect(getTestDbUri());
    await Task.deleteMany({});
    await User.deleteMany({});

    const ts = Date.now();
    userAEmail = `usera_${ts}@example.com`;
    userBEmail = `userb_${ts}@example.com`;
    adminEmail = `admin_${ts}@example.com`;
  });

  afterAll(async () => {
    await Task.deleteMany({});
    await User.deleteMany({});
    await mongoose.disconnect();
  });

  test("POST /api/auth/signup creates a user and does not return password", async () => {
    const res = await request(app).post("/api/auth/signup").send({
      name: "User A",
      email: userAEmail,
      password,
    });

    expect(res.status).toBe(201);
    expect(res.body.user).toBeDefined();
    expect(res.body.user.email).toBe(userAEmail);
    expect(res.body.user.role).toBe("user");
    expect(res.body.user.password).toBeUndefined();
  });

  test("POST /api/auth/signup returns 409 for duplicate email", async () => {
    const res = await request(app).post("/api/auth/signup").send({
      name: "User A Duplicate",
      email: userAEmail,
      password,
    });

    expect(res.status).toBe(409);
    expect(res.body.message).toBe("This email is already registered");
  });

  test("POST /api/auth/login fails with 401 on wrong password", async () => {
    const res = await request(app).post("/api/auth/login").send({
      email: userAEmail,
      password: "WrongPassword123",
    });

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Invalid email or password");
  });

  test("POST /api/auth/login returns 200 and JWT token on valid password", async () => {
    const res = await request(app).post("/api/auth/login").send({
      email: userAEmail,
      password,
    });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.password).toBeUndefined();
    tokenA = res.body.token;
  });

  test("GET /api/tasks returns 401 without token", async () => {
    const res = await request(app).get("/api/tasks");

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Unauthorized");
  });

  test("GET /api/tasks only shows own tasks and hides other users' tasks", async () => {
    await request(app).post("/api/auth/signup").send({
      name: "User B",
      email: userBEmail,
      password,
    });
    const loginB = await request(app).post("/api/auth/login").send({
      email: userBEmail,
      password,
    });
    tokenB = loginB.body.token;

    await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ title: "User A Task" });

    const createB = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${tokenB}`)
      .send({ title: "User B Task" });
    taskBId = createB.body.task._id;

    const resA = await request(app)
      .get("/api/tasks")
      .set("Authorization", `Bearer ${tokenA}`);

    expect(resA.status).toBe(200);
    expect(resA.body.tasks).toHaveLength(1);
    expect(resA.body.tasks[0].title).toBe("User A Task");
  });

  test("PUT /api/tasks/:id returns 404 when updating another user's task", async () => {
    const res = await request(app)
      .put(`/api/tasks/${taskBId}`)
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ title: "Attempted Edit", status: "done" });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe("Task not found");
  });

  test("GET /api/admin/tasks returns 403 for normal user", async () => {
    const res = await request(app)
      .get("/api/admin/tasks")
      .set("Authorization", `Bearer ${tokenA}`);

    expect(res.status).toBe(403);
    expect(res.body.message).toBe(
      "Access denied. This route is for admins only."
    );
  });

  test("GET /api/admin/tasks returns all tasks with owner details for admin", async () => {
    const signupAdmin = await request(app).post("/api/auth/signup").send({
      name: "Admin User",
      email: adminEmail,
      password,
    });
    await User.updateOne(
      { _id: signupAdmin.body.user.id },
      { role: "admin" }
    );

    const loginAdmin = await request(app).post("/api/auth/login").send({
      email: adminEmail,
      password,
    });
    adminToken = loginAdmin.body.token;

    const res = await request(app)
      .get("/api/admin/tasks")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body.tasks).toHaveLength(2);

    const titles = res.body.tasks.map((t) => t.title);
    expect(titles).toContain("User A Task");
    expect(titles).toContain("User B Task");

    for (const task of res.body.tasks) {
      expect(task.owner).toBeDefined();
      expect(task.owner.name).toBeTruthy();
      expect(task.owner.email).toBeTruthy();
      expect(task.owner.password).toBeUndefined();
    }
  });

  test("Login token expires in 1 day", () => {
    const decoded = jwt.decode(tokenA);
    expect(decoded.exp - decoded.iat).toBe(86400);
  });

  test("Signup rejects weak password", async () => {
    const res = await request(app).post("/api/auth/signup").send({
      name: "Weak User",
      email: `weak_${Date.now()}@example.com`,
      password: "weak",
    });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/8-128 characters/);
  });

  test("Rejects MongoDB operator injection ($gt) and XSS payloads", async () => {
    const nosqlRes = await request(app)
      .post("/api/auth/login")
      .send({ email: { $gt: "" }, password });
    expect(nosqlRes.status).toBe(400);

    const xssRes = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ title: "<script>alert(1)</script>" });
    expect(xssRes.status).toBe(400);
  });

  test("Rejects request body larger than 10kb", async () => {
    const bigTitle = "a".repeat(11 * 1024);
    const res = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${tokenA}`)
      .send({ title: bigTitle });

    expect(res.status).toBe(413);
  });

  test("Sets Helmet security headers, hides X-Powered-By, and blocks non-localhost CORS", async () => {
    const healthRes = await request(app).get("/health");
    expect(healthRes.headers["x-powered-by"]).toBeUndefined();
    expect(healthRes.headers["x-content-type-options"]).toBe("nosniff");

    const corsRes = await request(app)
      .get("/health")
      .set("Origin", "https://evil.example.com");
    expect(corsRes.status).toBe(403);
  });

  test("Blocks login after 5 failed attempts with 429", async () => {
    // 1 failed login already ran earlier in this suite; run 4 more to hit 5, then 6th gets 429
    for (let i = 0; i < 4; i++) {
      const failRes = await request(app).post("/api/auth/login").send({
        email: userAEmail,
        password: "WrongPassword123",
      });
      expect(failRes.status).toBe(401);
    }

    const blockedRes = await request(app).post("/api/auth/login").send({
      email: userAEmail,
      password: "WrongPassword123",
    });
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.body.message).toMatch(/Too many failed login attempts/);
  });
});
