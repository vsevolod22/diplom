# Этап сборки
FROM node:20-bullseye AS builder

WORKDIR /app

ENV VITE_API_BASE_URL=/api/
ENV VITE_WS_BASE_URL=wss://dev.autobrief.ru/api/v1/

# Устанавливаем pnpm
RUN npm install -g pnpm

# Копируем файлы зависимостей
COPY package.json pnpm-lock.yaml ./

# Устанавливаем зависимости
RUN pnpm install --frozen-lockfile

# Копируем исходный код
COPY . .

# Собираем приложение
RUN pnpm run build && pnpm run build:admin

# Этап продакшн
FROM nginx:stable-alpine

# Копируем собранные приложения
COPY --from=builder /app/dist/ /usr/share/nginx/html/
COPY --from=builder /app/dist-admin/ /usr/share/nginx/html/

# Копируем конфигурацию nginx для SPA
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
