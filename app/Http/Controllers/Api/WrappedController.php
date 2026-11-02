<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Meeting;
use App\Models\Project;
use App\Models\Task;
use App\Models\TaskComment;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;

/**
 * Retrospectiva do semestre ("AcadFlow Wrapped"): números do usuário no
 * semestre atual (jan–jun ou jul–dez). A data de conclusão de uma tarefa é o
 * updated_at das tarefas em "done" (mesmo critério do gráfico do painel).
 */
class WrappedController extends Controller
{
    private const WEEKDAYS = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];

    public function __invoke(Request $request): JsonResponse
    {
        $user = $request->user();
        $now = CarbonImmutable::now();
        $start = $now->month >= 7 ? $now->setDate($now->year, 7, 1)->startOfDay() : $now->startOfYear();
        $label = ($now->month >= 7 ? '2º' : '1º').' semestre de '.$now->year;

        $projects = $user->projects()->withCount('tasks')->get(['projects.id', 'projects.name', 'projects.progress']);
        $projectIds = $projects->pluck('id');

        $doneInPeriod = fn () => Task::whereIn('project_id', $projectIds)
            ->where('status', 'done')
            ->whereBetween('updated_at', [$start, $now]);

        $mine = $doneInPeriod()->assignedTo($user->id)->get(['id', 'due_date', 'updated_at']);
        $team = $doneInPeriod()->with('assignees:users.id,name,avatar')->get(['id', 'assignee_id', 'updated_at']);
        // Sem tarefa própria concluída, os gráficos usam as do grupo
        $base = $mine->isNotEmpty() ? $mine : $team;

        $weekdays = array_fill(0, 7, 0);
        $hours = ['manha' => 0, 'tarde' => 0, 'noite' => 0, 'madrugada' => 0];
        foreach ($base as $t) {
            $at = CarbonImmutable::parse($t->updated_at)->setTimezone(config('app.schedule_timezone') ?: config('app.timezone'));
            $weekdays[$at->dayOfWeekIso - 1]++;
            $h = $at->hour;
            $hours[$h < 5 ? 'madrugada' : ($h < 12 ? 'manha' : ($h < 18 ? 'tarde' : 'noite'))]++;
        }
        $bestDay = max($weekdays) > 0 ? self::WEEKDAYS[array_search(max($weekdays), $weekdays, true)] : null;

        $topProject = $projects->sortByDesc(fn ($p) => [$p->progress, $p->tasks_count])->first();

        return response()->json([
            'period'      => ['label' => $label, 'start' => $start->toDateString(), 'end' => $now->toDateString()],
            'name'        => $user->display_name ?: strtok((string) $user->name, ' '),
            'done'        => $mine->count(),
            'team_done'   => $team->count(),
            'per_week'    => round($mine->count() / max(1, $start->diffInWeeks($now)), 1),
            'weekdays'    => $weekdays,
            'best_day'    => $bestDay,
            'streak'      => $this->longestStreak($mine),
            'projects'    => $projects->count(),
            'projects_completed' => $projects->where('progress', '>=', 100)->count(),
            'top_project' => $topProject ? ['id' => $topProject->id, 'name' => $topProject->name, 'progress' => $topProject->progress, 'tasks' => $topProject->tasks_count] : null,
            'top_colleague' => $this->topColleague($team, $user->id),
            'comments'    => TaskComment::where('user_id', $user->id)->whereBetween('created_at', [$start, $now])->count(),
            'meetings'    => Meeting::whereIn('project_id', $projectIds)->whereBetween('scheduled_at', [$start, $now])->count(),
            'persona'     => $this->persona($mine, $hours),
        ]);
    }

    /** Maior sequência de dias seguidos com ao menos uma tarefa concluída. */
    private function longestStreak(Collection $tasks): int
    {
        $days = $tasks->map(fn ($t) => CarbonImmutable::parse($t->updated_at)->toDateString())->unique()->sort()->values();
        $best = $run = 0;
        $prev = null;
        foreach ($days as $d) {
            $run = $prev && CarbonImmutable::parse($prev)->addDay()->toDateString() === $d ? $run + 1 : 1;
            $best = max($best, $run);
            $prev = $d;
        }

        return $best;
    }

    /** Colega (outro membro) com mais tarefas concluídas no período. */
    private function topColleague(Collection $team, int $me): ?array
    {
        $count = [];
        $people = [];
        foreach ($team as $t) {
            $ids = $t->assignees->pluck('id')->all() ?: array_filter([$t->assignee_id]);
            foreach ($ids as $id) {
                if ($id === $me) {
                    continue;
                }
                $count[$id] = ($count[$id] ?? 0) + 1;
                $people[$id] ??= $t->assignees->firstWhere('id', $id);
            }
        }
        if (! $count) {
            return null;
        }
        arsort($count);
        $id = array_key_first($count);
        $person = $people[$id] ?? \App\Models\User::find($id, ['id', 'name', 'avatar']);

        return $person ? ['name' => $person->name, 'avatar' => $person->avatar, 'done' => $count[$id]] : null;
    }

    /** Estilo do semestre: pela relação com o prazo ou pelo horário das entregas. */
    private function persona(Collection $mine, array $hours): array
    {
        $withDue = $mine->filter(fn ($t) => $t->due_date);
        if ($withDue->count() >= 3) {
            $diffs = $withDue->map(fn ($t) => CarbonImmutable::parse($t->updated_at)->startOfDay()->diffInDays(CarbonImmutable::parse($t->due_date), false));
            $lastMinute = $diffs->filter(fn ($d) => $d >= 0 && $d <= 1)->count();
            $early = $diffs->filter(fn ($d) => $d >= 3)->count();
            if ($early / $withDue->count() >= 0.5) {
                return ['key' => 'adiantado', 'title' => 'Adiantado de plantão', 'text' => 'Metade das suas entregas saiu com 3 dias ou mais de folga. O prazo corre atrás de você.'];
            }
            if ($lastMinute / $withDue->count() >= 0.5) {
                return ['key' => 'ultimo-minuto', 'title' => 'Mestre do último minuto', 'text' => 'Você vive no limite do prazo, e entrega. Adrenalina pura.'];
            }
        }
        $top = array_search(max($hours), $hours, true);

        return match (max($hours) > 0 ? $top : 'comeco') {
            'manha'     => ['key' => 'manha', 'title' => 'Madrugador produtivo', 'text' => 'Suas entregas acontecem de manhã. Café e Kanban.'],
            'tarde'     => ['key' => 'tarde', 'title' => 'Ritmo de tarde', 'text' => 'É depois do almoço que o seu semestre anda.'],
            'noite'     => ['key' => 'noite', 'title' => 'Coruja do semestre', 'text' => 'Quando a noite chega, as tarefas saem do caos.'],
            'madrugada' => ['key' => 'madrugada', 'title' => 'Lenda da madrugada', 'text' => 'Entregas depois da meia-noite. Respeito.'],
            default     => ['key' => 'comeco', 'title' => 'Começando a jornada', 'text' => 'Seu semestre está só começando. O plano já tem lugar para crescer.'],
        };
    }
}
