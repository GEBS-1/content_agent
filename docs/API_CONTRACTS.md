# PREPROMO AI OS — API Contracts (Phase 1)

**Base URL:** `http://localhost:3001/api/v1`  
**Content-Type:** `application/json`

---

## Common

### Error Response

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable message",
    "details": []
  }
}
```

| HTTP Status | Code | Description |
|-------------|------|-------------|
| 400 | `VALIDATION_ERROR` | Invalid request body |
| 401 | `UNAUTHORIZED` | Missing or invalid token |
| 403 | `FORBIDDEN` | Insufficient permissions |
| 404 | `NOT_FOUND` | Resource not found |
| 409 | `CONFLICT` | Duplicate email, etc. |
| 429 | `RATE_LIMITED` | Too many requests |
| 500 | `INTERNAL_ERROR` | Server error |

---

## Health

### `GET /health`

No authentication required.

**Response 200:**

```json
{
  "status": "ok",
  "version": "1.0.0",
  "timestamp": "2026-07-05T09:00:00.000Z",
  "services": {
    "database": "ok",
    "redis": "ok"
  }
}
```

---

## Authentication

### `POST /auth/register`

**Request:**

```json
{
  "email": "user@example.com",
  "password": "securePassword123",
  "name": "John Doe"
}
```

| Field | Type | Rules |
|-------|------|-------|
| email | string | Valid email, unique |
| password | string | Min 8 characters |
| name | string | Min 1, max 100 characters |

**Response 201:**

```json
{
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "name": "John Doe",
    "role": "EDITOR",
    "createdAt": "2026-07-05T09:00:00.000Z"
  },
  "tokens": {
    "accessToken": "eyJ...",
    "refreshToken": "eyJ...",
    "expiresIn": 900
  }
}
```

---

### `POST /auth/login`

**Request:**

```json
{
  "email": "user@example.com",
  "password": "securePassword123"
}
```

**Response 200:** Same shape as register response.

**Response 401:**

```json
{
  "error": {
    "code": "UNAUTHORIZED",
    "message": "Invalid email or password"
  }
}
```

---

### `POST /auth/refresh`

**Request:**

```json
{
  "refreshToken": "eyJ..."
}
```

**Response 200:**

```json
{
  "tokens": {
    "accessToken": "eyJ...",
    "refreshToken": "eyJ...",
    "expiresIn": 900
  }
}
```

---

### `GET /auth/me`

**Headers:** `Authorization: Bearer <accessToken>`

**Response 200:**

```json
{
  "user": {
    "id": "uuid",
    "email": "user@example.com",
    "name": "John Doe",
    "role": "EDITOR",
    "createdAt": "2026-07-05T09:00:00.000Z"
  }
}
```

---

## AI (RouterAI Proxy)

### `POST /ai/chat`

**Headers:** `Authorization: Bearer <accessToken>`

**Request:**

```json
{
  "model": "openai/gpt-4o-mini",
  "messages": [
    { "role": "system", "content": "You are a helpful assistant." },
    { "role": "user", "content": "Hello!" }
  ],
  "temperature": 0.7,
  "maxTokens": 1024
}
```

| Field | Type | Required | Default |
|-------|------|----------|---------|
| model | string | Yes | — |
| messages | array | Yes | — |
| temperature | number | No | 0.7 |
| maxTokens | number | No | 1024 |

**Response 200:**

```json
{
  "id": "chatcmpl-xxx",
  "model": "openai/gpt-4o-mini",
  "content": "Hello! How can I help you today?",
  "usage": {
    "promptTokens": 20,
    "completionTokens": 10,
    "totalTokens": 30
  }
}
```

**Response 502 (RouterAI error):**

```json
{
  "error": {
    "code": "AI_SERVICE_ERROR",
    "message": "RouterAI request failed"
  }
}
```

---

## Types (Shared)

```typescript
type UserRole = 'ADMIN' | 'EDITOR' | 'VIEWER';

interface UserPublic {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}
```

Defined in `@prepromo/shared`.
