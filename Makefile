# Всё для запуска проекта: нужен только Docker.
.PHONY: run stop logs clean help

COMPOSE = docker compose

run: ## собрать и запустить сайт, сервер и базу
	@sh scripts/make-env.sh
	@$(COMPOSE) up --build --detach --wait || { $(COMPOSE) logs --tail=50; exit 1; }
	@port=$$(sed -n "s/^APP_PORT=//p" .env | tr -d "\r"); \
	echo ""; echo "Git Зрение: http://localhost:$${port:-5173}"; \
	grep -q "^GITHUB_CLIENT_ID=." .env && grep -q "^GITHUB_CLIENT_SECRET=." .env || \
	echo "Вход отключён: впишите GITHUB_CLIENT_ID и GITHUB_CLIENT_SECRET в .env и повторите make run."

stop: ## остановить, данные сохранятся
	@$(COMPOSE) down

logs: ## показывать журнал сервера и базы
	@$(COMPOSE) logs --follow

clean: ## остановить и удалить базу с историей разборов
	@$(COMPOSE) down --volumes

help: ## список команд
	@sed -n "s/^\([a-z]*\):.*## /make \1 — /p" Makefile
