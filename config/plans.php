<?php

/*
|--------------------------------------------------------------------------
| Planos de assinatura (AcadFlow)
|--------------------------------------------------------------------------
|
| Catálogo central dos planos. Para mudar preço ou limites de um plano,
| edite somente aqui. O valor `price` é o que será cobrado no ASAAS (em reais).
| Use `null` em qualquer limite para significar "ilimitado".
|
| Mudar o preço só vale para assinaturas novas: o Asaas guarda o valor de
| cada assinatura no dia em que ela foi criada.
|
| IA (Haiku 5.5): até ~20 páginas o pedido fica abaixo de 100 mil tokens; acima
| disso o preço por token sobe 5x. Por isso o PDF tem teto de 20 páginas.
|
*/

return [

    // Quantos dias de tolerância manter o plano ativo após um pagamento vencer.
    'grace_days' => (int) env('PLAN_GRACE_DAYS', 3),

    // Preços por ciclo. O anual dá "2 meses grátis" (paga 10 meses, usa 12).
    'plans' => [

        'free' => [
            'name'        => 'Gratuito',
            'description' => 'Para começar a organizar seu primeiro grupo.',
            'prices' => [
                'monthly' => 0.0,
                'annual'  => 0.0,
            ],
            'limits' => [
                'projects'      => 2,   // projetos que o usuário pode CRIAR (ser dono)
                'members'       => 4,   // membros por grupo
                'ai_per_month'  => 0,   // IA só nos planos pagos
                'ai_pdf_pages'  => 0,   // páginas do PDF enviado para a IA
                'storage_mb'    => 15,  // espaço total dos arquivos dos grupos do dono
                'file_mb'       => 5,   // tamanho máximo de cada arquivo
                'polls'         => 3,   // votações de "Ideias do grupo" por projeto
            ],
            // Valem para o grupo todo: o que conta é o plano do dono do projeto.
            'features' => [
                'live_cursors' => false, // cursores dos colegas no Kanban e no mural
                'board'        => false, // mural
                'rehearsal'    => false, // ensaio da apresentação
                'report'       => false, // relatório de contribuição para o professor
            ],
        ],

        'pro' => [
            'name'        => 'Pro Grupo',
            'description' => 'Para grupos que levam os trabalhos a sério.',
            'prices' => [
                'monthly' => 29.90,
                'annual'  => 299.00, // 29,90 × 10 (2 meses grátis)
            ],
            'limits' => [
                'projects'      => 5,
                'members'       => 7,
                'ai_per_month'  => 20,
                'ai_pdf_pages'  => 20,
                'storage_mb'    => 300,
                'file_mb'       => 25,
                'polls'         => null,
            ],
            'features' => [
                'live_cursors' => true,
                'board'        => true,
                'rehearsal'    => true,
                'report'       => true,
            ],
        ],

        'ultra' => [
            'name'        => 'Ultra Grupo',
            'description' => 'Sem limites de grupo. Para quem vive de projetos.',
            'prices' => [
                'monthly' => 79.90,
                'annual'  => 799.00, // 79,90 × 10 (2 meses grátis)
            ],
            'limits' => [
                'projects'      => null,
                'members'       => null,
                'ai_per_month'  => 50,
                'ai_pdf_pages'  => 20,
                'storage_mb'    => 1024,
                'file_mb'       => 50,
                'polls'         => null,
            ],
            'features' => [
                'live_cursors' => true,
                'board'        => true,
                'rehearsal'    => true,
                'report'       => true,
            ],
        ],

        'business' => [
            'name'        => 'Business',
            'description' => 'Para empresas, instituições e equipes maiores.',
            'prices' => [
                'monthly' => 1899.00,
                'annual'  => 18990.00, // 1.899,00 × 10 (2 meses grátis)
            ],
            'limits' => [
                'projects'      => null,
                'members'       => 50,
                // Pessoas na organização (o dono incluído). Só o Business tem organização.
                'seats'         => 50,
                // IA e armazenamento valem para a organização inteira: ~30 usos e 2 GB por vaga.
                'ai_per_month'  => 1500,
                'ai_pdf_pages'  => 50,
                'storage_mb'    => 102400,
                // Acima de 50 MB o arquivo vai direto para o storage; só funciona de
                // verdade com UPLOAD_MAX_MB alto (Supabase Pro). Ver config/filesystems.php.
                'file_mb'       => 250,
                'polls'         => null,
            ],
            'features' => [
                'live_cursors' => true,
                'board'        => true,
                'rehearsal'    => true,
                'report'       => true,
            ],
        ],

    ],
];
