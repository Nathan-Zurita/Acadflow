<?php

/*
|--------------------------------------------------------------------------
| Dados legais do AcadFlow
|--------------------------------------------------------------------------
|
| Quem vende (Decreto 7.962/2013) e quem controla os dados (LGPD, art. 9º)
| precisa aparecer no site: nome ou razão social, CPF ou CNPJ, endereço e um
| e-mail que responda. Preencha pelas variáveis de ambiente; o que estiver
| vazio simplesmente não aparece no rodapé nem nos documentos.
|
| Ao mudar o texto dos Termos ou da Privacidade, troque a versão: quem aceitou
| a versão antiga vê o aviso para aceitar de novo ao entrar.
|
*/

return [

    'provider_name'     => env('LEGAL_PROVIDER_NAME'),     // nome completo ou razão social
    'provider_document' => env('LEGAL_PROVIDER_DOCUMENT'), // CPF ou CNPJ
    'provider_address'  => env('LEGAL_PROVIDER_ADDRESS'),  // endereço físico (pode ser o fiscal)

    // Atendimento (Decreto 7.962: resposta em até 5 dias) e canal da LGPD
    'support_email' => env('SUPPORT_EMAIL', 'contato@acadflow.online'),
    'privacy_email' => env('PRIVACY_EMAIL', env('SUPPORT_EMAIL', 'contato@acadflow.online')),

    // Versão dos documentos (data da última mudança, AAAA-MM-DD)
    'terms_version' => '2026-11-03',

    // Registros de acesso (Marco Civil, art. 15: no mínimo 6 meses)
    'access_log_months' => 6,

    // Direito de arrependimento (CDC, art. 49)
    'withdrawal_days' => 7,
];
