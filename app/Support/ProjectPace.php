<?php

namespace App\Support;

use App\Models\Project;
use Carbon\CarbonImmutable;

/**
 * Ritmo do grupo: compara quanto do prazo já passou (do dia em que o projeto
 * foi criado até a entrega) com quanto do trabalho já foi feito. Tarefa em
 * revisão conta metade. O resultado vira "No ritmo", "2 dias atrás do ritmo"
 * ou "3 dias adiantados" na tela.
 */
final class ProjectPace
{
    /**
     * @return array{time: float, work: float, diff_days: int, days_left: int, span_days: int, start: string, end: string}|null
     */
    public static function for(Project $project): ?array
    {
        if (! $project->deadline) {
            return null;
        }

        $today = CarbonImmutable::today();
        $start = CarbonImmutable::parse($project->created_at)->startOfDay();
        $end = CarbonImmutable::parse($project->deadline)->startOfDay();
        if ($start->greaterThan($end)) {
            $start = $end;
        }

        $span = max(1, (int) round($start->diffInDays($end, false)));
        $time = min(1, max(0, $start->diffInDays($today, false) / $span));

        $counts = $project->tasks()
            ->selectRaw('count(*) as total')
            ->selectRaw("sum(case when status = 'done' then 1 else 0 end) as done")
            ->selectRaw("sum(case when status = 'review' then 1 else 0 end) as review")
            ->first();
        $total = (int) ($counts->total ?? 0);
        $work = $total ? ((int) $counts->done + 0.5 * (int) $counts->review) / $total : 0.0;

        return [
            'time' => round($time, 4),
            'work' => round($work, 4),
            'diff_days' => (int) round(($work - $time) * $span),
            'days_left' => (int) round($today->diffInDays($end, false)),
            'span_days' => $span,
            'start' => $start->toDateString(),
            'end' => $end->toDateString(),
        ];
    }
}
