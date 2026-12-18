# Taskovia API

A secure REST API built with Node.js, Express, and MongoDB where each user can only see and manage their own tasks, and admins can view tasks from all users.

## Features

- **User Signup & Login:** Account creation with unique email check and JWT-based authentication (1-day token expiry).
- **Password Policy & Hashing:** Passwords require at least 8 characters with uppercase, lowercase, and a number, and are hashed with `bcryptjs` (12 salt rounds).
- **Task Management (CRUD):** Authenticated users can create, view, update, and delete their own tasks. Accessing or modifying another user's task returns `404`.
- **Admin Access:** `GET /api/admin/tasks` lets admin users view all tasks along with each owner's name and email. Normal users receive `403`.
- **Rate Limiting:** Protects login (max 5 failed attempts per 15 minutes) and signup (max 10 attempts per 15 minutes).
- **Input Security:** Rejects MongoDB operator injection (`$`, `.` in keys) and basic XSS payloads (`<...>`, `javascript:`, inline event handlers), plus enforces strict field lengths and a `10kb` JSON body limit.

## Tech Stack

- **Runtime & Framework:** Node.js, Express
- **Database:** MongoDB, Mongoose
- **Auth & Security:** JSON Web Tokens (`jsonwebtoken`), `bcryptjs`, `helmet`, `cors`, `express-rate-limit`
- **Testing:** Jest, Supertest

## Getting Started

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Create a `.env` file in the project root (see `.env.example`) and set these variables:

- `PORT` — Port number for the server (for example, `5000`)
- `MONGO_URI` — Your MongoDB connection string
- `JWT_SECRET` — A random secret string (at least 32 characters long)

### 3. Start the server

```bash
npm start
```

### 4. Run tests

```bash
npm test
```

## API Routes

| Method | Route | Access | Description |
| ------ | ----- | ------ | ----------- |
| `GET` | `/health` | Public | Health check (`{ "status": "ok" }`) |
| `POST` | `/api/auth/signup` | Public | Register a new user (default role: `user`) |
| `POST` | `/api/auth/login` | Public | Log in and receive a JWT token |
| `GET` | `/api/auth/me` | Auth | Get the logged-in user's basic details |
| `POST` | `/api/tasks` | Auth | Create a new task owned by the logged-in user |
| `GET` | `/api/tasks` | Auth | List only the logged-in user's tasks |
| `PUT` | `/api/tasks/:id` | Auth | Update one of the logged-in user's tasks |
| `DELETE` | `/api/tasks/:id` | Auth | Delete one of the logged-in user's tasks |
| `GET` | `/api/admin/tasks` | Admin | List all users' tasks with owner name and email |

## Security Notes

- Security headers are enabled via `helmet`, and `X-Powered-By` is disabled.
- CORS allows only `localhost` / `127.0.0.1` origins (plus non-browser tools without an `Origin` header).
- Request bodies are limited to `10kb`.
- Server startup fails fast if `JWT_SECRET` is missing or shorter than 32 characters.
- Error responses hide internal server details.
- Passwords are never returned in API responses.
- **Note:** This is a demo/learning project and does not handle real payments or production billing.

## Tests

The project includes **15 automated tests** in `tests/api.test.js` using Jest and Supertest. They run against a separate `taskovia_test` database and clean up all test data after running.

```bash
npm test
```
