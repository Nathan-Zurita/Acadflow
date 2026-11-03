<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Schedule;
use Illuminate\Support\Facades\Storage;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

/*
| O agendador é disparado por HTTP (cron-job.org → /api/cron, a cada minuto).
| dailyAt/weeklyOn só rodam se o ping cair exatamente naquele minuto: um
| deploy ou instabilidade bastava para perder o dia. Por isso cada tarefa
| roda UMA vez por período a partir do horário marcado (recupera o atraso),
| com trava atômica no cache (banco) para nunca duplicar.
*/
$oncePerPeriod = function (string $name, string $after, ?int $weekday = null): Closure {
    return function () use ($name, $after, $weekday): bool {
        $now = now(config('app.schedule_timezone'));

        if ($weekday !== null) {
            $tooEarly = $now->dayOfWeekIso < $weekday
                || ($now->dayOfWeekIso === $weekday && $now->format('H:i') < $after);
            $period = $now->format('o-\WW');
        } else {
            $tooEarly = $now->format('H:i') < $after;
            $period = $now->toDateString();
        }

        return ! $tooEarly && Cache::add("schedule:{$name}:{$period}", $now->toIso8601String(), now()->addDays(8));
    };
};

// Exclusão definitiva de contas com soft delete além da carência (30 dias).
Schedule::command('auth:purge-deleted')->everyMinute()
    ->when($oncePerPeriod('auth:purge-deleted', '00:00'));

// Lembrete de tarefas que vencem amanhã (e-mail aos responsáveis).
Schedule::command('tasks:notify-due')->everyMinute()
    ->when($oncePerPeriod('tasks:notify-due', '08:00'));

// Resumo semanal por e-mail (segunda-feira de manhã).
Schedule::command('reports:weekly')->everyMinute()
    ->when($oncePerPeriod('reports:weekly', '08:00', weekday: 1));

// Gera atividade diária no storage de uploads: o Supabase free pausa
// projetos após 1 semana sem uso.
Schedule::call(fn () => Storage::disk(config('filesystems.uploads', 'public'))
    ->put('.keepalive', now()->toIso8601String()))
    ->everyMinute()->name('storage:keepalive')
    ->when($oncePerPeriod('storage:keepalive', '04:00'));

// Registros de acesso: o Marco Civil pede 6 meses; depois disso, apagamos.
Artisan::command('access-logs:prune', function () {
    $n = \App\Models\AccessLog::where('created_at', '<', now()->subMonths((int) config('legal.access_log_months')))->delete();
    $this->info("{$n} registros de acesso antigos apagados.");
})->purpose('Apaga registros de acesso com mais de 6 meses');

Schedule::command('access-logs:prune')->everyMinute()
    ->when($oncePerPeriod('access-logs:prune', '03:00'));
