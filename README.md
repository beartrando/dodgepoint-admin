# Админская панель Dodgepoint и Spin Sword Arena

Идущие бои и их параметры, запуск и остановка боёв, параметры по умолчанию (TASK-199).
«Управлять» у боя — участники, число ботов и параметры на ходу; «Баны» — список забаненных (TASK-205).
React + TypeScript + Vite; после сборки — обычные файлы, своего сервера и Docker-образа нет.

- Вход — логин и пароль учётной записи с ролью `admin` (TASK-198). Завести её: в контейнере auth `node dist/admin.js create <логин>`.
- Запросы идут на тот же домен: `/auth/*` и `/management/*` → gateway → orchestration, права проверяет сервер.
- Свой пароль меняется в разделе «Пароль» (TASK-223): остальные входы закрываются. Забыт — на сервере, `node dist/admin.js password <логин>`.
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

Пуш в `uat` сам выкладывает версию на UAT по SSH (TASK-218): архив распаковывается в `DEPLOY_PATH/vX.Y.Z`,
ссылка `current` переключается на него. Прежние версии остаются; вернуть — `ln -sfn vX.Y.Z current` в этой папке.

Секреты окружения `uat`: `DEPLOY_HOST`, `DEPLOY_USER`, `DEPLOY_KEY`, `DEPLOY_PATH` — папка панели на сервере,
отдельная от проекта. Ставит их `secret/set_secrets_for_admin.pl`.
`DEPLOY_FINGERPRINT` (SHA256 ключа сервера) — по желанию; пустой — сервер не проверяется.

Файлы раздаёт `app-nginx` по адресу `/admin/` из `current`: папка `DEPLOY_PATH` должна быть подключена
к его контейнеру как `/var/www/dodgepoint-admin`.
