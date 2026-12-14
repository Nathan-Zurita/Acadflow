<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Default Filesystem Disk
    |--------------------------------------------------------------------------
    |
    | Here you may specify the default filesystem disk that should be used
    | by the framework. The "local" disk, as well as a variety of cloud
    | based disks are available to your application for file storage.
    |
    */

    'default' => env('FILESYSTEM_DISK', 'public'),

    /*
    |--------------------------------------------------------------------------
    | Disco de Uploads (avatares e anexos)
    |--------------------------------------------------------------------------
    |
    | Disco usado para os arquivos enviados pelos usuários. Localmente fica em
    | 'public' (com storage:link). Em produção (Laravel Cloud) defina
    | UPLOAD_DISK=s3 para que os arquivos fiquem no object storage e
    | PERSISTAM entre deploys — sem o usuário precisar reenviar nada.
    |
    */

    'uploads' => env('UPLOAD_DISK', 'public'),

    /*
    | Maior arquivo que o armazenamento aceita hoje, em MB. Os limites dos planos
    | (file_mb) nunca passam disto. Supabase grátis: 50. Com o Supabase Pro,
    | suba o limite global do projeto e o do bucket e mude para 250.
    |
    | Até 50 MB o arquivo passa pelo servidor (o PHP aceita 50 MB, ver Dockerfile).
    | Acima disso o navegador envia direto para o storage com um link assinado,
    | o que exige UPLOAD_DISK=s3.
    */

    'upload_max_mb' => (int) env('UPLOAD_MAX_MB', 50),

    'server_upload_max_mb' => 50,

    /*
    |--------------------------------------------------------------------------
    | Filesystem Disks
    |--------------------------------------------------------------------------
    |
    | Below you may configure as many filesystem disks as necessary, and you
    | may even configure multiple disks for the same driver. Examples for
    | most supported storage drivers are configured here for reference.
    |
    | Supported drivers: "local", "ftp", "sftp", "s3"
    |
    */

    'disks' => [

        'local' => [
            'driver' => 'local',
            'root' => storage_path('app/private'),
            'serve' => true,
            'throw' => false,
            'report' => false,
        ],

        'public' => [
            'driver' => 'local',
            'root' => storage_path('app/public'),
            // URL relativa (independente de host): assim os avatares/anexos
            // funcionam em qualquer domínio (localhost, *.test, produção) sem
            // depender de APP_URL estar correto. Em produção, prefira UPLOAD_DISK=s3.
            'url' => '/storage',
            'visibility' => 'public',
            'throw' => false,
            'report' => false,
        ],

        's3' => [
            'driver' => 's3',
            'key' => env('AWS_ACCESS_KEY_ID'),
            'secret' => env('AWS_SECRET_ACCESS_KEY'),
            'region' => env('AWS_DEFAULT_REGION'),
            'bucket' => env('AWS_BUCKET'),
            'url' => env('AWS_URL'),
            'endpoint' => env('AWS_ENDPOINT'),
            'use_path_style_endpoint' => env('AWS_USE_PATH_STYLE_ENDPOINT', false),
            // Provedores compatíveis com S3 (Supabase, R2…) nem sempre aceitam os
            // checksums CRC32 que o SDK envia por padrão desde a 3.337.
            'request_checksum_calculation' => 'when_required',
            'response_checksum_validation' => 'when_required',
            'throw' => false,
            'report' => false,
        ],

    ],

    /*
    |--------------------------------------------------------------------------
    | Symbolic Links
    |--------------------------------------------------------------------------
    |
    | Here you may configure the symbolic links that will be created when the
    | `storage:link` Artisan command is executed. The array keys should be
    | the locations of the links and the values should be their targets.
    |
    */

    'links' => [
        public_path('storage') => storage_path('app/public'),
    ],

];
