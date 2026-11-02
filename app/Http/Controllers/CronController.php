<?php

namespace App\Http\Controllers;

use Illuminate\Support\Facades\Artisan;

/**
 * Agendador acionado por HTTP — para hospedagens sem cron (ex.: Render free).
 * Um serviço externo (cron-job.org) chama GET /api/cron/{CRON_TOKEN} a cada minuto,
 * o que roda o schedule:run e, de quebra, mantém a instância acordada.
 */
class CronController extends Controller
{
    public function __invoke(string $token)
    {
        $expected = (string) config('app.cron_token');

        abort_if($expected === '' || ! hash_equals($expected, $token), 404);

        // Termina as tarefas mesmo se o pinger encerrar a conexão antes.
        ignore_user_abort(true);
        set_time_limit(120);

        Artisan::call('schedule:run');

        return response()->noContent();
    }
}
