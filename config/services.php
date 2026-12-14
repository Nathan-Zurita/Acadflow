<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Third Party Services
    |--------------------------------------------------------------------------
    |
    | This file is for storing the credentials for third party services such
    | as Mailgun, Postmark, AWS and more. This file provides the de facto
    | location for this type of information, allowing packages to have
    | a conventional file to locate the various service credentials.
    |
    */

    'postmark' => [
        'key' => env('POSTMARK_API_KEY'),
    ],

    'resend' => [
        'key' => env('RESEND_API_KEY'),
    ],

    'ses' => [
        'key' => env('AWS_ACCESS_KEY_ID'),
        'secret' => env('AWS_SECRET_ACCESS_KEY'),
        'region' => env('AWS_DEFAULT_REGION', 'us-east-1'),
    ],

    'slack' => [
        'notifications' => [
            'bot_user_oauth_token' => env('SLACK_BOT_USER_OAUTH_TOKEN'),
            'channel' => env('SLACK_BOT_USER_DEFAULT_CHANNEL'),
        ],
    ],

    'google' => [
        'client_id' => env('GOOGLE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_CLIENT_SECRET'),
        'redirect' => env('GOOGLE_REDIRECT_URI'),
    ],

    'anthropic' => [
        'api_key' => env('ANTHROPIC_API_KEY'),
        'model' => env('ANTHROPIC_MODEL', 'claude-haiku-5-5'),
    ],

    'asaas' => [
        // Chave de API gerada no painel do ASAAS (Configurações > Integrações > API).
        'key' => env('ASAAS_API_KEY'),
        // URL base da API. Sandbox (testes) por padrão; troque por produção quando for ao ar.
        // Sandbox:  https://sandbox.asaas.com/api/v3
        // Produção: https://api.asaas.com/v3
        'base_url' => env('ASAAS_BASE_URL', 'https://sandbox.asaas.com/api/v3'),
        // Token secreto que VOCÊ inventa e cadastra no webhook do ASAAS, para
        // garantir que a notificação veio mesmo deles.
        'webhook_token' => env('ASAAS_WEBHOOK_TOKEN'),
        // Enviar callback de redirect pós-pagamento. Requer um site cadastrado
        // na conta ASAAS (Minha Conta > Informações). Deixe false até cadastrar,
        // senão a criação de assinatura falha com 400 ("Não há domínio configurado").
        'enable_callback' => env('ASAAS_ENABLE_CALLBACK', false),
        // Cartão com renovação automática pelo checkout recorrente do Asaas.
        // Precisa de site cadastrado na conta (o checkout exige as URLs de volta)
        // e dos eventos de cobrança, assinatura e checkout no webhook. Deixe false
        // até testar no sandbox; com false só existe a fatura (Pix, boleto ou cartão avulso).
        'card_checkout' => env('ASAAS_CARD_CHECKOUT', false),
        // Endereço https para onde o Asaas devolve a pessoa depois do checkout.
        // Vazio = APP_URL. Só precisa em teste local (o Asaas recusa localhost).
        'callback_url' => env('ASAAS_CALLBACK_URL'),
    ],

    // Estatísticas de uso anônimas (sem cookies). Em produção usa o site do AcadFlow
    // no GoatCounter; em desenvolvimento e testes fica desligado, a menos que
    // GOATCOUNTER_URL seja definida (vazia também desliga).
    'goatcounter' => [
        'url' => env('GOATCOUNTER_URL', env('APP_ENV') === 'production' ? 'https://acadflow-nz.goatcounter.com/count' : null),
    ],

    // Google Analytics 4. Desligado fora de produção por padrão para não
    // misturar acessos de desenvolvimento com os dados reais.
    'google_analytics' => [
        'measurement_id' => env('GA_MEASUREMENT_ID'),
        'enabled' => env('GA_ENABLED', env('APP_ENV') === 'production'),
    ],

];
