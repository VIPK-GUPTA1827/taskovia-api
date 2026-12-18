process.env.JWT_SECRET = "test-only-jwt-secret-key-minimum-32-chars";
require("dotenv").config();
const request = require("supertest");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const app = require("../src/app");
const User = require("../src/models/User");
const Task = require("../src/models/Task");
const {
  loginLimiter,
  signupLimiter,
  changePasswordLimiter,
} = require("../src/middleware/rateLimiters");

jest.setTimeout(30000);

const DEFAULT_PASSWORD = "TestPassword123";
let userCounter = 0;

const getTestDbUri = () => {
  const baseUri = process.env.MONGO_URI;
  if (!baseUri) {
    throw new Error("MONGO_URI must be set in .env to run tests");
  }
  const url = new URL(baseUri);
  url.pathname = "/taskovia_test";
  return url.toString();
};

const nextEmail = (prefix = "user") => {
  userCounter += 1;
  return `${prefix}_${Date.now()}_${userCounter}@example.com`;
};

const createUserAndToken = async ({
  name = "Test User",
  email = nextEmail(),
  password = DEFAULT_PASSWORD,
  role = "user",
} = {}) => {
  const signupRes = await request(app).post("/api/auth/signup").send({
    name,
    email,
    password,
  });
  if (role === "admin") {
    await User.updateOne({ _id: signupRes.body.user.id }, { role: "admin" });
  }
  const loginRes = await request(app).post("/api/auth/login").send({
    email,
    password,
  });
  return {
    email,
    password,
    user: loginRes.body.user,
    token: loginRes.body.token,
  };
};

describe("Taskovia API", () => {
  beforeAll(async () => {
    await mongoose.connect(getTestDbUri());
    const dbName = mongoose.connection.name;
    if (!dbName || !dbName.toLowerCase().includes("test")) {
      await mongoose.disconnect();
      throw new Error(
        `SAFETY ABORT: Refusing to run tests against non-test database "${dbName}"`
      );
    }

    await Task.deleteMany({});
    await User.deleteMany({});
  });

  beforeEach(() => {
    for (const limiter of [loginLimiter, signupLimiter, changePasswordLimiter]) {
      limiter.resetKey("::ffff:127.0.0.1");
      limiter.resetKey("127.0.0.1");
    }
  });

  afterAll(async () => {
    await Task.deleteMany({});
    await User.deleteMany({});
    await mongoose.disconnect();
  });

  test("POST /api/auth/signup creates a user and does not return password", async () => {
    const email = nextEmail("signup");
    const res = await request(app).post("/api/auth/signup").send({
      name: "Signup User",
      email,
      password: DEFAULT_PASSWORD,
    });

    expect(res.status).toBe(201);
    expect(res.body.user).toBeDefined();
    expect(res.body.user.email).toBe(email);
    expect(res.body.user.role).toBe("user");
    expect(res.body.user.password).toBeUndefined();
  });

  test("POST /api/auth/signup returns generic 400 error for duplicate email without leaking registration", async () => {
    const email = nextEmail("dup");
    await request(app).post("/api/auth/signup").send({
      name: "First User",
      email,
      password: DEFAULT_PASSWORD,
    });

    const res = await request(app).post("/api/auth/signup").send({
      name: "Duplicate User",
      email,
      password: DEFAULT_PASSWORD,
    });

    expect(res.status).toBe(400);
    expect(res.body.message).toBe(
      "Unable to complete signup. Please check your details."
    );
    expect(res.body.message).not.toMatch(/already registered|exists|email/i);
  });

  test("POST /api/auth/login fails with 401 on wrong password", async () => {
    const { email } = await createUserAndToken();
    const res = await request(app).post("/api/auth/login").send({
      email,
      password: "WrongPassword123",
    });

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Invalid email or password");
  });

  test("POST /api/auth/login returns 200 and 1-day JWT token on valid password", async () => {
    const { email, password } = await createUserAndToken();
    const res = await request(app).post("/api/auth/login").send({
      email,
      password,
    });

    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.password).toBeUndefined();
    const decoded = jwt.decode(res.body.token);
    expect(decoded.exp - decoded.iat).toBe(86400);
  });

  test("GET /api/auth/me returns user details on valid token without password", async () => {
    const { email, token } = await createUserAndToken({ name: "Me User" });
    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.user.email).toBe(email);
    expect(res.body.user.name).toBe("Me User");
    expect(res.body.user.password).toBeUndefined();
  });

  test("GET /api/tasks returns 401 without token", async () => {
    const res = await request(app).get("/api/tasks");

    expect(res.status).toBe(401);
    expect(res.body.message).toBe("Unauthorized");
  });

  test("POST /api/tasks rejects empty title and invalid status with 400", async () => {
    const { token } = await createUserAndToken();

    const emptyTitle = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${token}`)
      .send({ title: "   " });
    expect(emptyTitle.status).toBe(400);

    const badStatus = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${token}`)
      .send({ title: "Valid Title", status: "in-progress" });
    expect(badStatus.status).toBe(400);
  });

  test("GET /api/tasks only shows own tasks and hides other users' tasks", async () => {
    const userA = await createUserAndToken({ name: "User A" });
    const userB = await createUserAndToken({ name: "User B" });

    await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ title: "User A Task" });

    await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${userB.token}`)
      .send({ title: "User B Task" });

    const resA = await request(app)
      .get("/api/tasks")
      .set("Authorization", `Bearer ${userA.token}`);

    expect(resA.status).toBe(200);
    expect(resA.body.tasks).toHaveLength(1);
    expect(resA.body.tasks[0].title).toBe("User A Task");
  });

  test("PUT /api/tasks/:id returns 404 when updating another user's task", async () => {
    const userA = await createUserAndToken();
    const userB = await createUserAndToken();

    const createB = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${userB.token}`)
      .send({ title: "User B Task" });

    const res = await request(app)
      .put(`/api/tasks/${createB.body.task._id}`)
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ title: "Attempted Edit", status: "done" });

    expect(res.status).toBe(404);
    expect(res.body.message).toBe("Task not found");
  });

  test("PATCH /api/tasks/:id partially updates own task, rejects empty/invalid ID with 400, and returns 404 for other user's task", async () => {
    const userA = await createUserAndToken();
    const userB = await createUserAndToken();

    const taskA = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ title: "Patch Me", description: "Keep this" });
    const taskB = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${userB.token}`)
      .send({ title: "B Task" });

    const patchOwn = await request(app)
      .patch(`/api/tasks/${taskA.body.task._id}`)
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ status: "done" });
    expect(patchOwn.status).toBe(200);
    expect(patchOwn.body.task.status).toBe("done");
    expect(patchOwn.body.task.title).toBe("Patch Me");
    expect(patchOwn.body.task.description).toBe("Keep this");

    const patchOther = await request(app)
      .patch(`/api/tasks/${taskB.body.task._id}`)
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ status: "done" });
    expect(patchOther.status).toBe(404);

    const patchBadId = await request(app)
      .patch("/api/tasks/bad-id")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ status: "done" });
    expect(patchBadId.status).toBe(400);

    const patchEmpty = await request(app)
      .patch(`/api/tasks/${taskA.body.task._id}`)
      .set("Authorization", `Bearer ${userA.token}`)
      .send({});
    expect(patchEmpty.status).toBe(400);
  });

  test("DELETE /api/tasks/:id deletes own task and returns 404 afterwards", async () => {
    const { token } = await createUserAndToken();
    const created = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${token}`)
      .send({ title: "Delete Me" });
    const taskId = created.body.task._id;

    const delRes = await request(app)
      .delete(`/api/tasks/${taskId}`)
      .set("Authorization", `Bearer ${token}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.message).toBe("Task deleted");

    const getAfterDel = await request(app)
      .get(`/api/tasks/${taskId}`)
      .set("Authorization", `Bearer ${token}`);
    expect(getAfterDel.status).toBe(404);
  });

  test("GET /api/admin/tasks returns 403 for normal user", async () => {
    const { token } = await createUserAndToken();
    const res = await request(app)
      .get("/api/admin/tasks")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(403);
    expect(res.body.message).toBe(
      "Access denied. This route is for admins only."
    );
  });

  test("GET /api/admin/tasks returns all tasks with owner details for admin", async () => {
    const user = await createUserAndToken({ name: "Regular Owner" });
    const admin = await createUserAndToken({
      name: "Admin Owner",
      role: "admin",
    });

    await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ title: "Owner Task 1" });

    await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${admin.token}`)
      .send({ title: "Owner Task 2" });

    const res = await request(app)
      .get("/api/admin/tasks")
      .set("Authorization", `Bearer ${admin.token}`);

    expect(res.status).toBe(200);
    const titles = res.body.tasks.map((t) => t.title);
    expect(titles).toContain("Owner Task 1");
    expect(titles).toContain("Owner Task 2");

    for (const task of res.body.tasks) {
      expect(task.owner).toBeDefined();
      expect(task.owner.name).toBeTruthy();
      expect(task.owner.email).toBeTruthy();
      expect(task.owner.password).toBeUndefined();
    }
  });

  test("Signup rejects weak password", async () => {
    const res = await request(app).post("/api/auth/signup").send({
      name: "Weak User",
      email: nextEmail("weak"),
      password: "weak",
    });

    expect(res.status).toBe(400);
    expect(res.body.message).toMatch(/max 72 bytes/);
  });

  test("Rejects MongoDB operator injection ($gt) and XSS payloads", async () => {
    const { token } = await createUserAndToken();

    const nosqlRes = await request(app)
      .post("/api/auth/login")
      .send({ email: { $gt: "" }, password: DEFAULT_PASSWORD });
    expect(nosqlRes.status).toBe(400);

    const xssRes = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${token}`)
      .send({ title: "<script>alert(1)</script>" });
    expect(xssRes.status).toBe(400);
  });

  test("Rejects request body larger than 10kb", async () => {
    const { token } = await createUserAndToken();
    const bigTitle = "a".repeat(11 * 1024);
    const res = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${token}`)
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

  test("POST /api/auth/logout invalidates the old token", async () => {
    const { token } = await createUserAndToken();
    const logoutRes = await request(app)
      .post("/api/auth/logout")
      .set("Authorization", `Bearer ${token}`);
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);
    expect(meAfterLogout.status).toBe(401);
  });

  test("POST /api/auth/change-password rejects wrong current password, invalidates old token on success, and allows login with new password", async () => {
    const { email, password, token } = await createUserAndToken();

    const wrongCurrent = await request(app)
      .post("/api/auth/change-password")
      .set("Authorization", `Bearer ${token}`)
      .send({
        currentPassword: "WrongPassword123",
        newPassword: "NewValidPass123",
      });
    expect(wrongCurrent.status).toBe(401);

    const newPassword = "NewValidPass123";
    const changeOk = await request(app)
      .post("/api/auth/change-password")
      .set("Authorization", `Bearer ${token}`)
      .send({
        currentPassword: password,
        newPassword,
      });
    expect(changeOk.status).toBe(200);

    const meWithOldToken = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);
    expect(meWithOldToken.status).toBe(401);

    const loginWithNew = await request(app).post("/api/auth/login").send({
      email,
      password: newPassword,
    });
    expect(loginWithNew.status).toBe(200);
    expect(loginWithNew.body.token).toBeTruthy();
  });

  test("Auth middleware returns 500 (not 401) when database query fails", async () => {
    const { token } = await createUserAndToken();
    const spy = jest
      .spyOn(User, "findById")
      .mockRejectedValueOnce(new Error("Simulated DB outage"));

    const res = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);

    spy.mockRestore();
    expect(res.status).toBe(500);
    expect(res.body.message).toBe("Internal server error");
  });

  test("Admin check uses current DB role rather than stale role in token", async () => {
    const { email, token } = await createUserAndToken({ role: "admin" });
    await User.updateOne({ email }, { role: "user" });

    const res = await request(app)
      .get("/api/admin/tasks")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(403);
  });

  test("PUT and DELETE /api/tasks/:id return 400 for invalid ObjectId format", async () => {
    const { token } = await createUserAndToken();

    const putRes = await request(app)
      .put("/api/tasks/not-a-valid-id")
      .set("Authorization", `Bearer ${token}`)
      .send({ title: "Updated" });
    expect(putRes.status).toBe(400);
    expect(putRes.body.message).toBe("Invalid task ID");

    const delRes = await request(app)
      .delete("/api/tasks/not-a-valid-id")
      .set("Authorization", `Bearer ${token}`);
    expect(delRes.status).toBe(400);
    expect(delRes.body.message).toBe("Invalid task ID");
  });

  test("GET /api/tasks/:id returns own task, 404 for another user's task, and 400 for invalid ID", async () => {
    const userA = await createUserAndToken();
    const userB = await createUserAndToken();

    const ownRes = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${userA.token}`)
      .send({ title: "Single Fetch Task", status: "done" });
    const otherRes = await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${userB.token}`)
      .send({ title: "Other User Task" });

    const getOwn = await request(app)
      .get(`/api/tasks/${ownRes.body.task._id}`)
      .set("Authorization", `Bearer ${userA.token}`);
    expect(getOwn.status).toBe(200);
    expect(getOwn.body.task.title).toBe("Single Fetch Task");

    const getOther = await request(app)
      .get(`/api/tasks/${otherRes.body.task._id}`)
      .set("Authorization", `Bearer ${userA.token}`);
    expect(getOther.status).toBe(404);

    const getInvalid = await request(app)
      .get("/api/tasks/bad-id")
      .set("Authorization", `Bearer ${userA.token}`);
    expect(getInvalid.status).toBe(400);
    expect(getInvalid.body.message).toBe("Invalid task ID");
  });

  test("GET /api/tasks and /api/admin/tasks support pagination, status filter, and reject invalid query params", async () => {
    const user = await createUserAndToken();
    const admin = await createUserAndToken({ role: "admin" });

    await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ title: "Done Task", status: "done" });
    await request(app)
      .post("/api/tasks")
      .set("Authorization", `Bearer ${user.token}`)
      .send({ title: "Pending Task", status: "pending" });

    const pagedRes = await request(app)
      .get("/api/tasks?page=1&limit=1&status=done")
      .set("Authorization", `Bearer ${user.token}`);
    expect(pagedRes.status).toBe(200);
    expect(pagedRes.body.tasks).toHaveLength(1);
    expect(pagedRes.body.tasks[0].status).toBe("done");
    expect(pagedRes.body.total).toBe(1);
    expect(pagedRes.body.page).toBe(1);
    expect(pagedRes.body.totalPages).toBe(1);

    const badPage = await request(app)
      .get("/api/tasks?page=0")
      .set("Authorization", `Bearer ${user.token}`);
    expect(badPage.status).toBe(400);

    const badLimit = await request(app)
      .get("/api/tasks?limit=101")
      .set("Authorization", `Bearer ${user.token}`);
    expect(badLimit.status).toBe(400);

    const badStatus = await request(app)
      .get("/api/tasks?status=archived")
      .set("Authorization", `Bearer ${user.token}`);
    expect(badStatus.status).toBe(400);

    const adminPaged = await request(app)
      .get("/api/admin/tasks?page=1&limit=2&status=pending")
      .set("Authorization", `Bearer ${admin.token}`);
    expect(adminPaged.status).toBe(200);
    expect(adminPaged.body.page).toBe(1);
    expect(typeof adminPaged.body.total).toBe("number");
    expect(typeof adminPaged.body.totalPages).toBe("number");
    for (const t of adminPaged.body.tasks) {
      expect(t.status).toBe("pending");
    }
  });

  test("JWT uses HS256, omits role from payload, and auth middleware handles Bearer format strictly", async () => {
    const { token } = await createUserAndToken();
    const header = JSON.parse(
      Buffer.from(token.split(".")[0], "base64url").toString("utf8")
    );
    expect(header.alg).toBe("HS256");

    const decoded = jwt.decode(token);
    expect(decoded.id).toBeTruthy();
    expect(typeof decoded.tokenVersion).toBe("number");
    expect(decoded.role).toBeUndefined();

    const lowerBearer = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `bearer ${token}`);
    expect(lowerBearer.status).toBe(200);

    const extraWord = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token} extra`);
    expect(extraWord.status).toBe(401);

    const hs384Token = jwt.sign(
      { id: decoded.id, tokenVersion: decoded.tokenVersion },
      process.env.JWT_SECRET,
      { algorithm: "HS384", expiresIn: "1d" }
    );
    const wrongAlgRes = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${hs384Token}`);
    expect(wrongAlgRes.status).toBe(401);

    const prevSecret = process.env.JWT_SECRET;
    process.env.JWT_SECRET = "too-short";
    const shortSecretRes = await request(app)
      .get("/api/auth/me")
      .set("Authorization", `Bearer ${token}`);
    process.env.JWT_SECRET = prevSecret;
    expect(shortSecretRes.status).toBe(500);
  });

  test("Blocks login after 5 failed attempts with 429", async () => {
    const { email } = await createUserAndToken();

    for (let i = 0; i < 5; i++) {
      const failRes = await request(app).post("/api/auth/login").send({
        email,
        password: "WrongPassword123",
      });
      expect(failRes.status).toBe(401);
    }

    const blockedRes = await request(app).post("/api/auth/login").send({
      email,
      password: "WrongPassword123",
    });
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.body.message).toMatch(/Too many failed login attempts/);
  });
});
