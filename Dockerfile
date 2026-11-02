# Imagem de produção do AcadFlow (Render, Koyeb, qualquer host com Docker).
# Configuração (.env) NÃO entra na imagem: tudo vem das variáveis do painel
# e os caches são gerados no start (docker/start.sh), já com elas carregadas.

# 1) Front-end (Vite → public/build)
FROM node:22-alpine AS assets
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY resources ./resources
COPY vite.config.ts tsconfig.json tailwind.config.js postcss.config.js ./
RUN npm run build

# 2) Aplicação PHP
FROM php:8.3-cli

COPY --from=mlocati/php-extension-installer /usr/bin/install-php-extensions /usr/local/bin/
RUN apt-get update && apt-get install -y --no-install-recommends git unzip \
    && rm -rf /var/lib/apt/lists/* \
    && install-php-extensions pdo_mysql gd zip intl bcmath pcntl opcache
COPY --from=composer:2 /usr/bin/composer /usr/bin/composer

WORKDIR /app

# Dependências primeiro (camada reaproveitada quando só o código muda).
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-scripts --no-autoloader --prefer-dist --no-interaction

COPY . .
COPY --from=assets /app/public/build ./public/build

RUN composer dump-autoload --optimize --no-dev \
    && mkdir -p storage/framework/cache storage/framework/sessions storage/framework/views storage/logs bootstrap/cache \
    && sed -i 's/\r$//' docker/start.sh

# Opcache ligado no CLI (o servidor é o `artisan serve`).
RUN echo "opcache.enable_cli=1" > /usr/local/etc/php/conf.d/zz-opcache-cli.ini

# Processos paralelos do servidor embutido do PHP.
ENV PHP_CLI_SERVER_WORKERS=4

EXPOSE 10000
CMD ["sh", "docker/start.sh"]
