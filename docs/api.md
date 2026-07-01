# REST API

The Mackin server is a thin HTTP wrapper around the SDK. Use it when you want to access Mackin from any language, or run it as a shared service that multiple processes connect to.

## Running the server

```bash
cd mackin
npm install
npm run build
npm run start
```

The server runs on `http://localhost:3000` by default.

## Configuration

Set these environment variables before starting:

```bash
export MACKIN_DB_PATH=./mackin.db      # where to store the SQLite file
export ANTHROPIC_API_KEY=sk-...        # optional, enables better embeddings
export PORT=3000                        # server port
```

## Endpoints

All requests and responses are JSON. Set `Content-Type: application/json` on POST requests.

---

### `GET /`

Returns API info and lists all available endpoints.

```bash
curl http://localhost:3000/
```

---

### `POST /sessions`

Create a new session.

```bash
curl -X POST http://localhost:3000/sessions \
  -H "Content-Type: application/json" \
  -d '{"id": "my-session", "name": "Market research task"}'
```

**Body:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `id` | string | no | Session ID. Auto-generated if omitted. |
| `name` | string | no | Human-readable session name |
| `metadata` | object | no | Arbitrary JSON metadata |

**Response:** `201 Created`
```json
{ "id": "my-session", "name": "Market research task", "createdAt": "2024-01-15 10:30:00" }
```

---

### `GET /sessions/:id`

Get session metadata.

```bash
curl http://localhost:3000/sessions/my-session
```

**Response:** `200 OK` or `404 Not Found`

---

### `POST /sessions/:id/write`

Write a reasoning entry to a session.

```bash
curl -X POST http://localhost:3000/sessions/my-session/write \
  -H "Content-Type: application/json" \
  -d '{
    "agent": "researcher",
    "decision": "use SEC filing over news article",
    "reasoning": "SEC filing is audited and timestamped, news article is 3 days old",
    "alternatives_considered": ["Bloomberg article", "Reuters summary"],
    "confidence": 0.91,
    "flags": ["verify_with_analyst"],
    "tags": ["source-selection", "financial"]
  }'
```

**Body:**
| Field | Type | Required |
|-------|------|----------|
| `agent` | string | yes |
| `decision` | string | yes |
| `reasoning` | string | yes |
| `alternatives_considered` | string[] | no |
| `confidence` | number (0-1) | no (default 0.5) |
| `flags` | string[] | no |
| `tags` | string[] | no |

**Response:** `201 Created` — returns the full entry with generated ID and embedding.

---

### `POST /sessions/:id/read`

Query entries from a session.

```bash
curl -X POST http://localhost:3000/sessions/my-session/read \
  -H "Content-Type: application/json" \
  -d '{
    "agent": "writer",
    "filter": {"tags": ["financial"], "confidence_min": 0.8},
    "semantic_query": "what sources were chosen",
    "limit": 5
  }'
```

**Body:**
| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `agent` | string | no | Who's asking (logged, not filtered) |
| `filter.tags` | string[] | no | Match entries with any of these tags |
| `filter.confidence_min` | number | no | Minimum confidence threshold |
| `filter.agent_id` | string | no | Only from this agent |
| `filter.created_after` | string | no | ISO timestamp lower bound |
| `filter.created_before` | string | no | ISO timestamp upper bound |
| `semantic_query` | string | no | Natural language query for fallback search |
| `limit` | number | no | Max entries to return (default 10) |

**Response:** `200 OK`
```json
{ "entries": [...], "count": 3 }
```

---

### `GET /sessions/:id/conflicts`

Detect contradictions between agents.

```bash
curl http://localhost:3000/sessions/my-session/conflicts?topic=revenue
```

**Query params:**
| Param | Description |
|-------|-------------|
| `topic` | Optional. Narrows comparison to entries relevant to this topic. |

**Response:** `200 OK`
```json
{
  "conflicts": [
    {
      "entry_a": { ... },
      "entry_b": { ... },
      "reason": "Same topic, different agents, nearly identical framing but different conclusions (similarity: 0.80)"
    }
  ],
  "count": 1
}
```

---

### `GET /sessions/:id/trace`

Get all entries in chronological order.

```bash
curl http://localhost:3000/sessions/my-session/trace
```

**Response:** `200 OK`
```json
{ "entries": [...ordered by created_at ASC...], "count": 10 }
```

---

### `DELETE /sessions/:id`

Delete a session and all its entries.

```bash
curl -X DELETE http://localhost:3000/sessions/my-session
```

**Response:** `204 No Content` or `404 Not Found`

---

### `GET /health`

```bash
curl http://localhost:3000/health
```

**Response:** `200 OK`
```json
{ "status": "ok", "version": "0.1.0" }
```

## Error responses

All errors return JSON:

```json
{ "error": "description of what went wrong" }
```

| Status | Meaning |
|--------|---------|
| 400 | Bad request (missing required fields) |
| 404 | Session not found |
| 409 | Session already exists (duplicate ID) |
| 500 | Server error |
