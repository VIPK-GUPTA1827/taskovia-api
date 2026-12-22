# Taskovia API

A secure REST API built with Node.js, Express, and MongoDB where each user can only view and manage their own tasks, while admins can view tasks across all users.

## Requirements

- **Node.js:** `22` or newer
- **MongoDB:** Local instance or MongoDB Atlas cluster

## Features

- **Authentication & Token Revocation:** Signup, login (1-day `HS256` JWT), `GET /api/auth/me`, `POST /api/auth/logout`, and `POST /api/auth/change-password` using `tokenVersion` so old tokens stop working immediately after logout or password change.
- **Password Policy & Hashing:** Passwords require at least 8 characters (max 72 bytes) with uppercase, lowercase, and a number, hashed with `bcryptjs` (12 salt rounds).
- **Per-User Tasks (CRUD + Pagination):** Create, list (with `page`, `limit`, and `status` filter), get by ID, update (`PUT` / `PATCH`), and delete tasks. Accessing or modifying another user's task returns `404`.
- **Admin Access:** `GET /api/admin/tasks` lets admin users view all tasks (with pagination and `status` filter) along with each owner's name and email. Normal users receive `403`.
- **Rate Limiting:** Protects login (max 5 failed attempts per 15 minutes), signup (max 10 attempts per 15 minutes), and password change (max 5 attempts per 15 minutes).
- **Input & Transport Security:** `helmet`, disabled `X-Powered-By`, localhost-only CORS, `10kb` JSON body limit, nesting depth limit (max 10 levels), NoSQL operator (`$`, `.`) rejection, XSS tag/handler rejection, and graceful shutdown (`SIGINT` / `SIGTERM`).

## Tech Stack

- **Runtime & Framework:** Node.js (22+), Express
- **Database:** MongoDB, Mongoose
- **Auth & Security:** `jsonwebtoken`, `bcryptjs`, `helmet`, `cors`, `express-rate-limit`
- **Testing:** Jest, Supertest

## Getting Started

### 1. Clone and install dependencies

```bash
git clone https://github.com/VIPK-GUPTA1827/taskovia-api.git
cd taskovia-api
npm ci
```

### 2. Configure environment variables

Create a `.env` file in the project root (see `.env.example`) and set these variables:

- `PORT` — Server port (`1`-`65535`, defaults to `5000` if omitted)
- `MONGO_URI` — Your MongoDB connection string (`mongodb://...` or `mongodb+srv://...`)
- `JWT_SECRET` — A random secret string (must be at least 32 characters long)

### 3. Start the server

```bash
npm start
```

### 4. Run tests

```bash
npm test
```

> **WARNING:** Running `npm test` deletes all documents in the `taskovia_test` database before and after running tests. Never point tests at a database with real data. (Tests include a safety guard that aborts if the connected database name does not contain `test`.)

## API Routes (15 routes)

| Method | Route | Access | Description |
| ------ | ----- | ------ | ----------- |
| `GET` | `/health` | Public | Returns `200` when MongoDB is connected, `503` otherwise |
| `GET` | `/health/live` | Public | Liveness check — returns `200` while the server is running (does not check DB) |
| `GET` | `/health/ready` | Public | Readiness check — returns `200` when MongoDB is connected, `503` otherwise |
| `POST` | `/api/auth/signup` | Public | Register a new user (always creates `role: "user"`) |
| `POST` | `/api/auth/login` | Public | Log in and receive a 1-day `HS256` JWT token |
| `GET` | `/api/auth/me` | Auth | Get the logged-in user's basic details (no password) |
| `POST` | `/api/auth/logout` | Auth | Increment `tokenVersion` to invalidate current tokens |
| `POST` | `/api/auth/change-password` | Auth | Verify current password, update password, and revoke old tokens |
| `POST` | `/api/tasks` | Auth | Create a new task owned by the logged-in user |
| `GET` | `/api/tasks` | Auth | List own tasks (`?page=1&limit=20&status=pending\|done`, max limit `100`) |
| `GET` | `/api/tasks/:id` | Auth | Get one of the logged-in user's tasks by ID |
| `PUT` | `/api/tasks/:id` | Auth | Update one of the logged-in user's tasks |
| `PATCH` | `/api/tasks/:id` | Auth | Partially update one of the logged-in user's tasks |
| `DELETE` | `/api/tasks/:id` | Auth | Delete one of the logged-in user's tasks |
| `GET` | `/api/admin/tasks` | Admin | List all users' tasks with owner name & email (`?page=&limit=&status=`) |

**Health checks:** Use `/health/live` to check whether the server process is running, and `/health/ready` to check whether the database is connected.

## Example Requests (`curl`)

### Signup

```bash
curl -X POST http://localhost:5000/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{"name":"Vipin","email":"vipin@example.com","password":"Password123"}'
```

### Login

```bash
curl -X POST http://localhost:5000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"vipin@example.com","password":"Password123"}'
```

### Create a Task

```bash
curl -X POST http://localhost:5000/api/tasks \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_JWT_TOKEN" \
  -d '{"title":"Finish API docs","description":"Update README","status":"pending"}'
```

## Admin Access

- Public signup (`POST /api/auth/signup`) always creates users with `role: "user"` and ignores any `role` sent in the request body.
- To create an admin, update the user's `role` field to `"admin"` directly in MongoDB.
- On `GET /api/admin/tasks`, admins can see all tasks along with each task owner's `name` and `email`.

## Limitations & Security Notes

- **No email verification:** Signup does not send verification emails or verify inbox ownership.
- **In-memory IP rate limiting:** Rate limits are stored in memory per server instance and keyed by IP address, so counters reset when the server restarts.
- **Localhost CORS:** Browser CORS is restricted to `localhost` and `127.0.0.1` origins.
- **Demo project:** This is a learning/demo API and does not handle real payments or production billing.

## Tests

The project includes **26 automated tests** in `tests/api.test.js` using Jest and Supertest, with an isolated test-only JWT secret and automatic cleanup of the `taskovia_test` database.

```bash
npm test
```

## Author

Vipin Gupta — [Portfolio](https://vipingupta-portfolio.netlify.app/)
