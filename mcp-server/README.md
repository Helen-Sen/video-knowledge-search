# YouTube Search MCP Server

MCP-сервер для семантического поиска по базе YouTube-видео (PostgreSQL + pgvector, self-hosted Supabase).

## Быстрый старт

```bash
cd mcp-server
npm install
npm run build
```

Конфиг для Cursor: `.cursor/mcp.json` в корне репозитория (уже создан).

## Tools

---

### `search_videos` — семантический поиск

Вызывает Edge Function `search` → OpenAI embeddings → SQL `match_videos`.

**Параметры:**

| Имя | Тип | Обязательный | Описание |
|---|---|---|---|
| `query` | string | да | Запрос на естественном языке |
| `grade` | integer (1–12) | нет | Фильтр по классу |
| `subject` | string | нет | Фильтр по предмету (`programming`, `electronics`, …) |
| `language` | string | нет | Фильтр по языку (`Russian`, `Ukrainian`, …) |
| `match_threshold` | number (0–1) | нет | Минимальная схожесть, по умолчанию 0.3 |
| `match_count` | integer | нет | Максимум результатов, по умолчанию 10 |

**Пример вызова:**
```json
{
  "query": "как работают транзисторы",
  "subject": "electronics",
  "language": "Russian",
  "match_count": 5
}
```

**Пример ответа:**
```
Found 3 video(s):

1. **Транзистор — принцип работы**
   URL: https://youtube.com/watch?v=...
   Channel: ЭлектроНик | General | electronics | Russian
   Published: 2023-04-12 | Similarity: 87.4%
   Summary: В этом видео объясняется принцип работы биполярного транзистора…
```

---

### `search_by_title` — поиск по названию и summary

Текстовый поиск (ILIKE) по полям `title` и `summary_gen`.

**Параметры:**

| Имя | Тип | Обязательный | Описание |
|---|---|---|---|
| `query` | string | да | Ключевое слово или фраза |
| `limit` | integer | нет | Максимум результатов, по умолчанию 10 |

**Пример вызова:**
```json
{ "query": "Arduino", "limit": 5 }
```

---

### `list_filters` — доступные значения фильтров

Возвращает все уникальные значения `subject_gen`, `language_gen`, `grade` из базы. Используй перед `search_videos` чтобы знать точные значения фильтров.

**Параметры:** нет

**Пример ответа:**
```
Available filter values for search_videos:

**Subjects** (subject parameter):
  "electronics", "other", "programming"

**Languages** (language parameter):
  "Russian", "Ukrainian", "ukrainian"

**Grades** (grade parameter, integer 1–12):
  5, 6, 7, 8, 9, 10, 11
```

## Переменные окружения

| Переменная | Описание |
|---|---|
| `DB_HOST` | Хост PostgreSQL (default: localhost) |
| `DB_PORT` | Порт (default: 5432) |
| `DB_NAME` | База данных (default: postgres) |
| `DB_USER` | Пользователь (default: postgres) |
| `DB_PASSWORD` | Пароль |
| `SUPABASE_URL` | URL Supabase API (для search_videos) |
| `SUPABASE_ANON_KEY` | Anon key (для search_videos) |
