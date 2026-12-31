.PHONY: build
build:
	@docker compose build

up:
	@docker compose up -d

up-attached:
	@docker compose up

down:
	@docker compose down

deploy:
	git fetch origin main
	git reset --hard origin/main
	@docker compose -f compose.prod.yaml build --no-cache --pull
	@docker compose -f compose.prod.yaml up -d

deploy-down:
	@docker compose -f compose.prod.yaml down
