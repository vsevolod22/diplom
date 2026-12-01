# 🎬 WebSocket AV Recording Protocol

Endpoint:
```
ws://<host>/ws/meeting/{meeting_id}/record/
```

---

## 📡 Общая модель

Протокол состоит из двух типов обмена:

- 🧾 JSON-сообщения (контроль состояния, сигналы, мета-информация)
- 📦 Binary-сообщения (сырые медиа-чанки WebM)

---

## 🔄 Инициализация соединения

### ➤ SERVER → CLIENT: server_init

Бек отправляет сразу после подключения.

```json
{
  "type": "server_init",
  "track": "av",
  "is_finalized": false
}
```

---

### ➤ CLIENT → SERVER: client_ready

Сигнал готовности клиента к приёму/отправке данных.

```json
{
  "type": "client_ready"
}
```

### ➤ SERVER → CLIENT: ack

```json
{
  "type": "ack",
  "event": "client_ready"
}
```

---

## 🎬 Управление стримом

### ➤ CLIENT → SERVER: header

Начало нового stream (или смена потока).

```json
{
  "type": "header",
  "video_mime": "video/webm",
  "audio_mime": "audio/webm",
  "timeslice_ms": 1000,
  "codec": "vp8"
}
```

### ➤ SERVER → CLIENT: header_ack

```json
{
  "type": "header_ack",
  "stream_id": 0
}
```

📌 Поведение:
- завершает предыдущий stream (если есть)
- создаёт новый stream_id
- сбрасывает состояние chunk-потока

---

## 📦 Передача чанков

### ➤ CLIENT → SERVER: chunk (meta)

Описание чанка перед отправкой binary.

```json
{
  "type": "chunk",
  "seq": 1
}
```

---

### ➤ SERVER → CLIENT: ready

Разрешение на отправку binary данных.

```json
{
  "type": "ready",
  "seq": 1,
  "stream_id": 0
}
```

---

### ➤ CLIENT → SERVER: binary

Сырые данные WebM-фрагмента.

```
ArrayBuffer / bytes
```

📌 Требования:
- допускается только после ready
- должен соответствовать последнему seq

---

### ➤ SERVER → CLIENT: ack (chunk)

```json
{
  "type": "ack",
  "ok": true,
  "seq": 1,
  "stream_id": 0,
  "bytes": 200000,
  "duplicate": false
}
```

---

## 📊 Статус

### ➤ CLIENT → SERVER: status

```json
{
  "type": "status"
}
```

### ➤ SERVER → CLIENT: status response

```json
{
  "type": "status",
  "meeting_id": "<uuid>",
  "track": "av",
  "is_finalized": false,
  "received_count": 42,
  "from_init_duration_ms": 12000
}
```

---

## 🏁 Завершение

### ➤ CLIENT → SERVER: finalize

```json
{
  "type": "finalize"
}
```

### ➤ SERVER → CLIENT: finalize response

```json
{
  "type": "finalize",
  "ok": true,
  "meeting_id": "<uuid>"
}
```

---

## ⚠️ Ошибки

### ➤ SERVER → CLIENT: error

```json
{
  "type": "error",
  "message": "header required before binary",
  "stream_id": 0
}
```

---

## 🧠 Ключевые правила протокола

- header всегда открывает новый stream
- stream_id увеличивается автоматически
- chunk → всегда перед binary
- bin