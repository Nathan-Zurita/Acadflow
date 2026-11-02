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
# Tempo real (Pusher): a chave pública e o cluster entram no build do front.
# O Render passa as variáveis de ambiente do serviço como build args.
ARG PUSHER_APP_KEY=
ARG PUSHER_APP_CLUSTER=
ENV VITE_PUSHER_APP_KEY=$PUSHER_APP_KEY VITE_PUSHER_APP_CLUSTER=$PUSHER_APP_CLUSTER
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

# A imagem não traz php.ini: sem isto valem os padrões (upload 2M, post 8M) e
# anexos/PDFs maiores falham. O app aceita até 50 MB (AttachmentController).
RUN printf "upload_max_filesize=50M\npost_max_size=55M\nmemory_limit=256M\n" > /usr/local/etc/php/conf.d/zz-uploads.ini

# Processos paralelos do servidor embutido do PHP.
ENV PHP_CLI_SERVER_WORKERS=4

EXPOSE 10000
CMD ["sh", "docker/start.sh"]
