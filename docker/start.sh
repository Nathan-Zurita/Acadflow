#!/bin/sh
# Start do contêiner: tarefas de deploy (migrations, caches) e servidor HTTP.
set -e

php artisan app:deploy

# O Render informa a porta em $PORT (padrão dele: 10000).
exec php artisan serve --host=0.0.0.0 --port="${PORT:-10000}"
