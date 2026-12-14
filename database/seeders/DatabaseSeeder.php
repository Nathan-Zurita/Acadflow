<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;

/**
 * `php artisan migrate:fresh --seed` monta a base local com os dados de
 * demonstração. Não roda em produção: lá as contas são reais e o acesso de
 * admin vem de ADMIN_EMAILS (php artisan app:admin).
 */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $this->call(DemoSeeder::class);
    }
}
