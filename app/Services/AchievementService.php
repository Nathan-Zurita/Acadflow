<?php

namespace App\Services;

use App\Models\Meeting;
use App\Models\Project;
use App\Models\Task;
use App\Models\TaskComment;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Conquistas e sequência de dias. As conquistas são calculadas na hora a
 * partir dos dados (nada de contador paralelo); a tabela user_achievements só
 * registra quando cada uma foi desbloqueada, para avisar uma vez só.
 */
class AchievementService
{
    /** Marca interna: o usuário já passou pela primeira sincronização. */
    private const SYNCED = '_synced';

    /** Dia em que as conquistas entraram no ar (contas anteriores: 1ª vez em silêncio). */
    private const LAUNCH = '2026-11-03';

    /** key => [título, descrição, ícone, nível] */
    public const DEFS = [
        'first_task'  => ['Primeira entrega', 'Concluiu a primeira tarefa.', 'check', 'bronze'],
        'ten_tasks'   => ['Dez de dez', 'Concluiu 10 tarefas.', 'layers', 'silver'],
        'fifty_tasks' => ['Meia centena', 'Concluiu 50 tarefas.', 'trophy', 'gold'],
        'founder'     => ['Fundador', 'Criou o primeiro projeto.', 'folder', 'bronze'],
        'full_team'   => ['Grupo completo', 'Está num projeto com 4 ou mais pessoas.', 'users', 'silver'],
        'project_100' => ['Projeto 100%', 'Participou de um projeto concluído.', 'target', 'gold'],
        'streak_3'    => ['Em chamas', '3 dias seguidos entregando.', 'flame', 'bronze'],
        'streak_7'    => ['Semana perfeita', '7 dias seguidos entregando.', 'flame', 'gold'],
        'ai_planner'  => ['Plano com IA', 'Usou a IA para montar um plano.', 'sparkles', 'silver'],
        'no_overdue'  => ['Sem atraso', '5 tarefas concluídas e nenhuma atrasada.', 'clock', 'silver'],
        'talker'      => ['Comunicador', 'Escreveu 10 comentários nas tarefas.', 'chat', 'bronze'],
        'meeting'     => ['Reunião marcada', 'Marcou a primeira reunião do grupo.', 'calendar', 'bronze'],
    ];

    /** Sequência atual (até hoje ou ontem) e a maior de todas. */
    public function streaks(User $user): array
    {
        $days = Task::assignedTo($user->id)
            ->where('status', 'done')
            ->whereIn('project_id', $user->projects()->select('projects.id'))
            ->pluck('updated_at')
            ->map(fn ($d) => CarbonImmutable::parse($d)->toDateString())
            ->unique()->sort()->values();

        $best = $run = 0;
        $prev = null;
        foreach ($days as $d) {
            $run = $prev && CarbonImmutable::parse($prev)->addDay()->toDateString() === $d ? $run + 1 : 1;
            $best = max($best, $run);
            $prev = $d;
        }
        // A sequência atual só vale se a última entrega foi hoje ou ontem
        $today = CarbonImmutable::today()->toDateString();
        $yesterday = CarbonImmutable::yesterday()->toDateString();
        $current = in_array($prev, [$today, $yesterday], true) ? $run : 0;

        return ['current' => $current, 'best' => $best, 'today' => $prev === $today];
    }

    /**
     * Estado de todas as conquistas. Grava as recém-desbloqueadas e marca como
     * "new". Quem já usava o sistema antes das conquistas existirem recebe as
     * que já tinha em silêncio na primeira vez (para não soltar dez medalhas
     * de uma vez); conta nova vê a medalha desde a primeira.
     */
    public function sync(User $user): array
    {
        $projectIds = $user->projects()->pluck('projects.id');
        $done = Task::assignedTo($user->id)->whereIn('project_id', $projectIds)->where('status', 'done')->count();
        $overdue = Task::assignedTo($user->id)->whereIn('project_id', $projectIds)->get()->filter->isOverdue()->count();
        $streaks = $this->streaks($user);
        $biggestTeam = $projectIds->isEmpty() ? 0 : (int) DB::table('project_members')->whereIn('project_id', $projectIds)
            ->select('project_id', DB::raw('count(*) as n'))->groupBy('project_id')->get()->max('n');

        $progress = [
            'first_task'  => [$done, 1],
            'ten_tasks'   => [$done, 10],
            'fifty_tasks' => [$done, 50],
            'founder'     => [Project::where('owner_id', $user->id)->exists() ? 1 : 0, 1],
            'full_team'   => [$biggestTeam, 4],
            'project_100' => [Project::whereIn('id', $projectIds)->where('progress', '>=', 100)->exists() ? 1 : 0, 1],
            'streak_3'    => [$streaks['best'], 3],
            'streak_7'    => [$streaks['best'], 7],
            'ai_planner'  => [$user->ai_usage_period ? 1 : 0, 1],
            'no_overdue'  => [$overdue === 0 ? $done : 0, 5],
            'talker'      => [TaskComment::where('user_id', $user->id)->count(), 10],
            'meeting'     => [Meeting::where('created_by', $user->id)->exists() ? 1 : 0, 1],
        ];

        $stored = DB::table('user_achievements')->where('user_id', $user->id)->pluck('unlocked_at', 'key');
        $now = now();
        $firstSync = ! $stored->has(self::SYNCED);
        if ($firstSync) {
            DB::table('user_achievements')->insertOrIgnore(['user_id' => $user->id, 'key' => self::SYNCED, 'unlocked_at' => $now]);
        }
        $silent = $firstSync && $user->created_at?->lt(self::LAUNCH);
        $items = [];

        foreach (self::DEFS as $key => [$title, $text, $icon, $tier]) {
            [$value, $target] = $progress[$key];
            $earned = $value >= $target;
            $isNew = false;
            if ($earned && ! $stored->has($key)) {
                DB::table('user_achievements')->insertOrIgnore(['user_id' => $user->id, 'key' => $key, 'unlocked_at' => $now]);
                $stored[$key] = $now;
                $isNew = ! $silent;
            }
            $items[] = [
                'key' => $key, 'title' => $title, 'text' => $text, 'icon' => $icon, 'tier' => $tier,
                'progress' => min($value, $target), 'target' => $target,
                'unlocked' => $stored->has($key),
                'unlocked_at' => $stored->has($key) ? (string) $stored[$key] : null,
                'new' => $isNew,
            ];
        }

        return [
            'streak' => $streaks,
            'items' => $items,
            'unlocked' => collect($items)->where('unlocked', true)->count(),
            'first_sync' => $silent && collect($items)->where('unlocked', true)->isNotEmpty(),
        ];
    }
}
