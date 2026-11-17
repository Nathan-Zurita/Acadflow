# Analytics e monitoramento do AcadFlow

## Visão geral

O AcadFlow é uma SPA Vue 3/Vue Router servida por Laravel 13 e Inertia. A autenticação usa sessão/cookie (Laravel Sanctum). A camada `resources/js/analytics.ts` centraliza duas ferramentas:

- **GoatCounter:** medição anônima existente, sem cookies.
- **Google Analytics 4:** Google Tag oficial (`gtag.js`), habilitada somente quando o ambiente está configurado e a pessoa aceita cookies analíticos.

O GA4 não é carregado quando o Measurement ID está ausente, quando `GA_ENABLED=false` ou quando a escolha é “Somente essenciais”. A configuração usa `send_page_view: false`; as visualizações são enviadas manualmente pelo Vue Router para evitar duplicidade em navegação SPA.

## Configuração do ambiente

No ambiente de produção, configure:

```env
APP_ENV=production
APP_URL=https://acadflow.online
GA_MEASUREMENT_ID=G-XXXXXXXXXX
GA_ENABLED=true
```

Substitua `G-XXXXXXXXXX` pelo **ID da métrica** do fluxo da Web criado em Google Analytics → Administrador → Fluxos de dados. Não coloque o ID diretamente no código.

Em desenvolvimento, mantenha `GA_ENABLED=false`. A aplicação funciona normalmente sem ambas as variáveis e não faz solicitações ao Google.

Após alterar variáveis em uma instalação com cache de configuração, execute:

```bash
php artisan config:clear
php artisan config:cache
```

## Consentimento e privacidade

O banner oferece “Somente essenciais” e “Aceitar”. O GA4 só é baixado depois de “Aceitar”. A escolha fica em `localStorage` sob `acadflow:cookie-consent`; não contém identificador pessoal. A Política de Privacidade permite desativar novamente o Google Analytics neste navegador.

As configurações negam armazenamento/anúncios por padrão, Google Signals e personalização de anúncios. O código nunca envia:

- nome, e-mail, telefone, senha ou ID de usuário;
- IDs ou nomes de projetos, tarefas e reuniões;
- conteúdo, arquivos, mensagens, tokens, parâmetros de autenticação ou sessão.

Rotas dinâmicas são registradas pelo padrão (`/projects/:id/kanban`), sem o ID real. Query strings privadas não são enviadas; somente parâmetros de campanha (`utm_*` e `ref`) podem acompanhar a primeira origem.

No GA4, revise também Administrador → Configurações de dados:

1. defina uma retenção adequada à política do produto;
2. mantenha Google Signals desativado se não houver finalidade e consentimento específicos;
3. configure filtros de tráfego interno para a equipe;
4. marque `sign_up` como evento principal (conversão), se essa for a métrica desejada;
5. não habilite coleta de dados fornecidos pelo usuário.

## Eventos implementados

Todos são disparados somente depois de uma resposta bem-sucedida ou ação local válida.

| Evento | Quando ocorre | Parâmetros não pessoais |
| --- | --- | --- |
| `sign_up` | cadastro por senha ou Google concluído | `method`, `campaign_source` opcional |
| `login` | login por senha ou Google concluído | `method` |
| `logout` | encerramento da sessão concluído | — |
| `project_created` | projeto criado | `entity_type` |
| `project_updated` | projeto salvo | `entity_type` |
| `project_deleted` | projeto excluído | `entity_type` |
| `task_created` | tarefa criada por qualquer entrada central | `entity_type` |
| `task_completed` | mudança real para concluída | `entity_type`, `completion_method` |
| `task_deleted` | tarefa excluída | `entity_type` |
| `ai_used` | geração de plano concluída | `feature_name` |
| `ai_request_completed` | solicitação de IA concluída | `feature_name`, `result` |
| `ai_task_generated` | plano aplicado e tarefas criadas | `item_count` |
| `meeting_created` | reunião criada | `entity_type` |
| `meeting_updated` | reunião salva | `entity_type` |
| `search_performed` | busca global respondida | `search_scope`, `result_count` |
| `feature_used` | Pomodoro iniciado ou PWA instalada | `feature_name`, `action` |

`event_created` não foi implementado porque o calendário atual agrega tarefas e reuniões e não possui uma entidade genérica de evento. Não foi criada uma funcionalidade artificial apenas para gerar essa métrica.

## Visualizações de página

O `router.afterEach` registra a rota final após guards e redirecionamentos. Isso cobre landing page, login, cadastro, dashboard, calendário, projetos, Kanban, reuniões, configurações e as demais rotas públicas/privadas. O carregamento automático do Google está desativado, portanto cada navegação gera no máximo um `page_view` pelo AcadFlow.

## Publicação

1. Crie o fluxo da Web do domínio `https://acadflow.online` no GA4.
2. Cadastre `GA_MEASUREMENT_ID` e `GA_ENABLED=true` no provedor de produção.
3. Faça o deploy normal do projeto (`composer install`, migrações e `npm run build`, conforme a plataforma atual).
4. Limpe/recrie o cache de configuração.
5. Abra o site em uma janela limpa, aceite Analytics e valide no Tempo real.

Não é necessário instalar pacote npm nem alterar DNS para o GA4.

## Validação no GA4

### Tempo real

1. Abra Relatórios → Tempo real no Google Analytics.
2. Em uma janela anônima, visite `acadflow.online` e aceite Analytics.
3. Navegue entre duas telas e conclua uma ação de teste.
4. Confirme `page_view` e o evento correspondente. O processamento pode levar alguns instantes.

### DebugView

Para uma validação controlada, use a extensão oficial Google Analytics Debugger ou ative o modo de depuração pelo Tag Assistant, conectando `https://acadflow.online`. Depois abra Administrador → DebugView. Não use o Measurement ID de produção em desenvolvimento sem um filtro ou uma propriedade separada.

No DevTools, confirme também:

- antes do consentimento: nenhuma requisição para `googletagmanager.com` ou `google-analytics.com`;
- após “Aceitar”: um único `gtag/js` e chamadas `g/collect`;
- navegação SPA: um `page_view` por rota;
- “Somente essenciais”: nenhuma chamada do GA4;
- ausência de e-mails, nomes, conteúdo ou IDs reais nos payloads.

## Google Search Console e SEO

- Sitemap: `https://acadflow.online/sitemap.xml`
- Robots: `https://acadflow.online/robots.txt`
- Canônicas e `index,follow`: `/`, `/termos` e `/privacidade`.
- Demais rotas recebem `noindex,nofollow`; caminhos privados também são bloqueados em `robots.txt`.

No Search Console, adicione a propriedade do domínio ou prefixo de URL, conclua a verificação solicitada pelo Google e envie `/sitemap.xml`. A verificação por DNS ou arquivo externo permanece uma configuração manual e não é feita pelo código.

## Configurações manuais restantes

- criar a propriedade/fluxo GA4 e copiar o Measurement ID real;
- cadastrar as variáveis no ambiente de produção;
- configurar retenção, tráfego interno e eventos principais no GA4;
- verificar a propriedade e enviar o sitemap no Search Console;
- revisar periodicamente a Política de Privacidade e a base legal com orientação jurídica adequada ao negócio.
