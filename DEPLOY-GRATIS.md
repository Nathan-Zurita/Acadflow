# 🆓 Deploy gratuito do AcadFlow (Render + Aiven + Cloudflare R2 + cron-job.org)

Guia para colocar o AcadFlow no ar **sem pagar hospedagem**. Siga na ordem.

> Os planos gratuitos mudam com frequência. Os limites citados aqui eram os
> vigentes em nov/2026 — confira na página de preços de cada serviço.

---

## Por que essa combinação

Nenhum serviço gratuito sozinho cobre tudo o que o AcadFlow precisa. Então cada
peça vai para quem a oferece de graça:

| O sistema precisa de… | Onde fica | Plano grátis |
|---|---|---|
| Servidor PHP 8.3 + build do Vite | **Render** (Web Service, Docker) | 512 MB RAM, 750 h/mês, HTTPS e domínio próprio |
| Banco **MySQL** | **Aiven** (Free MySQL) | permanente, sem cartão |
| Uploads persistentes (avatar, anexos) | **Cloudflare R2** | 10 GB, sem taxa de saída |
| Agendador (3 tarefas diárias/semanais) | **cron-job.org** chamando `/api/cron/{token}` | grátis, a cada 1 min |
| E-mail transacional | **Resend** (já usado) | 3.000 e-mails/mês |
| Tempo real (Reverb) | ❌ desligado | o app cai para *polling* sozinho |

**Por que precisa de cada um:**

- O disco do Render é **apagado a cada deploy/reinício**. Por isso os uploads vão
  para o R2 e o banco fica fora (Aiven).
- O Render grátis **dorme após 15 min sem acesso** (o primeiro acesso depois
  disso leva cerca de 1 min). O cron-job.org chama o app **a cada minuto**, o que
  roda o agendador e também **mantém o app acordado**. Um serviço ligado 24h por
  dia gasta cerca de 744 h/mês, dentro das 750 h grátis.
- Não há worker de fila: `QUEUE_CONNECTION=sync` executa os jobs na hora.

**O que já foi preparado no código:**

- [Dockerfile](Dockerfile): build em 2 estágios (Vite + PHP 8.3) e caches gerados no start.
- [docker/start.sh](docker/start.sh): roda `php artisan app:deploy` e sobe o servidor na `$PORT`.
- [render.yaml](render.yaml): *Blueprint* com todas as variáveis.
- [CronController](app/Http/Controllers/CronController.php): rota `GET /api/cron/{token}` que roda `schedule:run`.
- `trustProxies` em [bootstrap/app.php](bootstrap/app.php): HTTPS correto atrás do proxy do Render.
- `SCHEDULE_TIMEZONE`: as tarefas das 08:00 rodam no horário de Brasília.

---

## Passo 0 — Subir o código para o GitHub

O Render faz o deploy a partir do GitHub. Faça commit e push destas mudanças na `main`.

---

## Passo 1 — Banco MySQL no Aiven

1. Crie uma conta em **aiven.io** (não pede cartão).
2. **Create service** → **MySQL** → tier **Free** (plano `Free-1-1gb`). ⚠️ Não use o *Developer*: ele é pago e só fica grátis enquanto durarem os créditos de teste.
3. Região: **North America** (o plano Free não deixa escolher a cidade; o Render usa Oregon, a mais próxima).
4. Quando o serviço estiver *Running*, abra **Overview → Connection information**
   e anote:
   - **Host**: `mysql-xxxx.aivencloud.com`
   - **Port**: um número como `12345`, que **não** é 3306
   - **User**: `avnadmin`
   - **Password**
   - **Database**: `defaultdb`
5. Na mesma tela, baixe o **CA certificate** (`ca.pem`). O Aiven exige conexão SSL.

> O Aiven exige chave primária em todas as tabelas (`sql_require_primary_key`).
> Todas as migrations do AcadFlow já têm, então não precisa mudar nada.

---

## Passo 2 — Uploads no Cloudflare R2

1. Crie uma conta em **dash.cloudflare.com** → **R2 Object Storage**. Para ativar
   o R2, a Cloudflare pede um cartão, mas não cobra nada dentro de 10 GB.
2. **Create bucket** → nome `acadflow-uploads`.
3. No bucket: **Settings → Public access → R2.dev subdomain → Allow**.
   Copie a URL pública, algo como `https://pub-xxxx.r2.dev`. Ela é o `AWS_URL`.
4. Em **R2 → Manage API tokens → Create API token**:
   - Permissão: **Object Read & Write**, só nesse bucket.
   - Copie o **Access Key ID** e o **Secret Access Key**. Eles aparecem uma única vez.
   - Copie também o **endpoint S3**: `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`.

| Variável | Valor |
|---|---|
| `UPLOAD_DISK` | `s3` |
| `AWS_ACCESS_KEY_ID` | Access Key ID do token |
| `AWS_SECRET_ACCESS_KEY` | Secret Access Key |
| `AWS_DEFAULT_REGION` | `auto` |
| `AWS_BUCKET` | `acadflow-uploads` |
| `AWS_ENDPOINT` | `https://<ACCOUNT_ID>.r2.cloudflarestorage.com` |
| `AWS_URL` | `https://pub-xxxx.r2.dev` |
| `AWS_USE_PATH_STYLE_ENDPOINT` | `true` |

> Os anexos são baixados pela própria aplicação. Só os avatares usam a URL
> pública. Como os nomes dos arquivos são aleatórios, não dá para adivinhar
> o caminho de um anexo.

---

## Passo 3 — E-mail (Resend)

1. Em **resend.com → API Keys**, crie uma chave (`re_...`).
2. Para mandar e-mail a **qualquer pessoa**, verifique o domínio `acadflow.online`
   em **Domains**. Isso exige adicionar alguns registros DNS. Depois use
   `MAIL_FROM_ADDRESS=noreply@acadflow.online`.
   - Sem domínio verificado, só dá para enviar ao **seu próprio e-mail**, usando
     `onboarding@resend.dev`.

---

## Passo 4 — Gerar a APP_KEY

No seu PC, dentro do projeto:

```bash
php artisan key:generate --show
```

Copie o valor inteiro, incluindo o prefixo `base64:`.

---

## Passo 5 — Criar o serviço no Render

1. Crie uma conta em **render.com** entrando com o GitHub.
2. **New → Blueprint** → escolha o repositório `Acadflow`. O Render lê o
   [render.yaml](render.yaml) e cria o serviço **acadflow** (Docker, plano Free).
3. Ele vai pedir as variáveis marcadas como segredo (`sync: false`). Preencha:

   | Variável | Valor |
   |---|---|
   | `APP_KEY` | gerada no Passo 4 |
   | `APP_URL` | `https://acadflow.onrender.com` (ajuste no Passo 7 se usar domínio próprio) |
   | `SANCTUM_STATEFUL_DOMAINS` | `acadflow.onrender.com,acadflow.online` |
   | `DB_PASSWORD` | do Aiven (Passo 1); host, porta e usuário já estão no `render.yaml` |
   | `AWS_*` | do R2 (Passo 2) |
   | `RESEND_API_KEY` / `MAIL_FROM_ADDRESS` | do Resend (Passo 3) |
   | `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | os que você já usa |
   | `GOOGLE_REDIRECT_URI` | `https://SEU-DOMINIO/api/auth/google/callback` |
   | `ANTHROPIC_API_KEY` | sua chave |
   | `ASAAS_API_KEY` / `ASAAS_WEBHOOK_TOKEN` | suas chaves |

   `CRON_TOKEN` é gerado automaticamente pelo Render.
4. O certificado CA do Aiven já está versionado em `docker/aiven-ca.pem`, que é
   o caminho apontado por `MYSQL_ATTR_SSL_CA`. Ele é público. Se você recriar o
   banco, troque o conteúdo desse arquivo e atualize `DB_HOST` e `DB_PORT` no
   [render.yaml](render.yaml).
5. **Manual Deploy → Deploy latest commit**. O primeiro build leva de 5 a 10 min.
   Nos **Logs**, você deve ver:
   `Migrations → Storage link → Config cache → View cache → Queue restart → ✅`
   e, em seguida, o servidor ouvindo na porta 10000.
6. Abra `https://acadflow.onrender.com`. O endereço exato aparece no topo do serviço.

> **Admin inicial:** para criar o admin automaticamente, defina também
> `ADMIN_EMAIL` e `ADMIN_PASSWORD` e faça um novo deploy.

---

## Passo 6 — Agendador + manter acordado (cron-job.org)

1. No Render → **Environment**, copie o valor de `CRON_TOKEN`.
2. Crie uma conta em **cron-job.org** → **Create cronjob**:
   - URL: `https://SEU-DOMINIO/api/cron/SEU_CRON_TOKEN`
   - Schedule: **Every 1 minute**
   - Em *Advanced*, desligue as notificações de falha. O primeiro acesso depois
     que o app dorme pode demorar.
3. Teste no navegador: a URL com o token certo responde **204** (página em
   branco). Com token errado, responde **404**.

Com isso, as três tarefas rodam no horário de Brasília:

- `auth:purge-deleted`: todo dia à 00:00.
- `tasks:notify-due`: todo dia às 08:00.
- `reports:weekly`: segunda-feira às 08:00.

---

## Passo 7 — Domínio próprio (acadflow.online)

1. No Render → serviço → **Settings → Custom Domains → Add** → `acadflow.online`.
   Adicione também `www.acadflow.online`, se quiser.
2. No painel DNS do seu domínio, crie os registros que o Render mostrar
   (A/ALIAS para o domínio raiz, CNAME para o `www`). O HTTPS é emitido automaticamente.
3. Atualize as variáveis e faça um novo deploy:
   - `APP_URL=https://acadflow.online`
   - `GOOGLE_REDIRECT_URI=https://acadflow.online/api/auth/google/callback`
   - `SANCTUM_STATEFUL_DOMAINS=acadflow.online,www.acadflow.online,acadflow.onrender.com`
4. **Google Cloud Console** → Credenciais → OAuth Client → adicione o redirect
   acima em **Authorized redirect URIs**.
5. **Asaas** → Webhooks → aponte para `https://acadflow.online/api/webhooks/asaas`.
6. No cron-job.org, troque a URL para usar o domínio novo.

---

## Passo 8 — Checklist pós-deploy

- [ ] A home abre com HTTPS, sem aviso de conteúdo misto.
- [ ] O cadastro chega com o código de verificação por e-mail.
- [ ] O login e o login com Google funcionam.
- [ ] Dá para criar um projeto e uma tarefa.
- [ ] Ao trocar a foto de perfil, ela aparece com uma URL `pub-xxxx.r2.dev`.
- [ ] Depois de **outro deploy**, a foto continua aparecendo.
- [ ] O upload de anexo funciona e o arquivo abre e baixa.
- [ ] A URL do cron responde 204, e o histórico do cron-job.org mostra sucesso.

---

## Trazer os dados atuais (opcional)

Se quiser levar o banco que você já tem (local ou de outro host):

```bash
mysqldump -u root acadflow > acadflow.sql
```

```bash
mysql --ssl-ca=ca.pem -h HOST_AIVEN -P PORTA -u avnadmin -p defaultdb < acadflow.sql
```

Os arquivos antigos de `storage/app/public` podem ser enviados para o bucket R2
pelo próprio painel da Cloudflare, mantendo os mesmos caminhos (`avatars/…`,
`attachments/…`).

---

## Limitações do plano grátis (e quando sair dele)

- **Sem tempo real:** o Reverb fica desligado e o app atualiza por *polling*.
- **512 MB de RAM e CPU fraca:** suficiente para TCC, demonstração e poucos
  usuários simultâneos.
- **500 min de build/mês no Render:** cada deploy gasta de 5 a 10 min.
  Evite dezenas de pushes por dia.
- **Se o cron-job.org parar,** o app volta a dormir e o primeiro acesso demora.
- **Banco free do Aiven:** tem pouco armazenamento. Acompanhe o uso no painel.

**Quando quiser tudo, incluindo o Reverb,** a alternativa gratuita é uma VM no
**Oracle Cloud Always Free**. Desde 2026, a cota é de 2 OCPU ARM e 12 GB de RAM.
Ela roda Nginx, PHP, MySQL, Reverb e o cron na mesma máquina. Em troca, pede
cartão, costuma faltar capacidade em algumas regiões e dá bem mais trabalho de
administração. O caminho pago mais simples é o **Laravel Cloud Starter**
(US$ 5/mês + uso), coberto em [DEPLOY.md](DEPLOY.md).
