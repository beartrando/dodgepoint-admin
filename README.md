# Админская панель Dodgepoint и Spin Sword Arena

Идущие бои и их параметры, запуск и остановка боёв, параметры по умолчанию (TASK-199).
React + TypeScript + Vite; после сборки — обычные файлы, своего сервера и Docker-образа нет.

- Вход — логин и пароль учётной записи с ролью `admin` (TASK-198). Завести её: в контейнере auth `node dist/admin.js create <логин>`.
- Запросы идут на тот же домен: `/auth/*` и `/management/*` → gateway → orchestration, права проверяет сервер.
- Токен хранится во вкладке браузера: закрыли вкладку — вход заново.

## Разработка

```
npm ci
GATEWAY_URL=http://localhost:9090 npm run dev   # http://localhost:5173/admin/
npm test
npm run build
```

Зависимости отдельные от монорепозитория: свой `package-lock.json`, из `pnpm-workspace.yaml` папка исключена.

## Версии

Пуш в `dev`, `uat` или `prod` собирает новую версию `vX.Y.Z` (dev — патч, uat — минорная, prod — мажорная)
и выпускает релиз GitHub с архивом `dodgepoint-admin-vX.Y.Z.tar.gz`. Номер виден в шапке панели.

## Выкладка

Файлы раздаёт `app-nginx` по адресу `/admin/`; как выложить версию или вернуть прежнюю — в его `README.md`.
