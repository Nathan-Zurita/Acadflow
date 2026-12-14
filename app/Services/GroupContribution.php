<?php

namespace App\Services;

use App\Models\Attachment;
use App\Models\Project;
use App\Models\TaskComment;
use App\Models\TaskTimeLog;
use App\Models\User;
use Carbon\CarbonImmutable;

/**
 * Quanto cada membro contribuiu para o projeto (usado no Raio-X do grupo e no
 * relatório de contribuição para o professor).
 *
 * Pontos = tarefas concluídas (divididas entre os responsáveis e com peso pela
 * prioridade) + horas de foco + comentários + arquivos + tarefas criadas,
 * menos tarefas atrasadas em aberto. A fatia de cada um é a parte dele no
 * total. A data de conclusão é o updated_at das tarefas em "done" (mesmo
 * critério do painel e da retrospectiva).
 */
class GroupContribution
{
    private const PRIORITY_WEIGHT = ['low' => 0.8, 'medium' => 1.0, 'high' => 1.3, 'urgent' => 1.6];

    private const PERSONAS = [
        'motor'    => ['Motor do grupo', 'Puxou a maior parte do trabalho.'],
        'foco'     => ['Foco total', 'Quem mais tempo passou focado nas tarefas.'],
        'voz'      => ['Voz do grupo', 'Quem mais conversou e tirou dúvidas nas tarefas.'],
        'prazo'    => ['Sempre no prazo', 'Entregou tudo dentro da data.'],
        'correndo' => ['Correndo atrás', 'Tem tarefas atrasadas esperando.'],
        'aviao'    => ['Modo avião', 'Quase não apareceu por aqui ainda.'],
        'orbita'   => ['Em órbita', 'Contribuindo no ritmo do grupo.'],
    ];

    public function for(Project $project): array
    {
        $members = $project->members()->get(['users.id', 'users.name', 'users.display_name', 'users.avatar']);
        $taskIds = $project->tasks()->pluck('id');
        $today = CarbonImmutable::today();

        $tasks = $project->tasks()
            ->with('assignees:users.id')
            ->get(['id', 'assignee_id', 'created_by', 'status', 'priority', 'due_date', 'updated_at']);

        $focus = TaskTimeLog::whereIn('task_id', $taskIds)->groupBy('user_id')
            ->selectRaw('user_id, SUM(seconds) as total')->pluck('total', 'user_id');
        $comments = TaskComment::whereIn('task_id', $taskIds)->groupBy('user_id')
            ->selectRaw('user_id, COUNT(*) as total')->pluck('total', 'user_id');
        $files = Attachment::where('project_id', $project->id)->groupBy('uploaded_by')
            ->selectRaw('uploaded_by, COUNT(*) as total')->pluck('total', 'uploaded_by');

        $stats = [];
        foreach ($members as $m) {
            $stats[$m->id] = [
                'done' => 0, 'credit' => 0.0, 'dated' => 0, 'on_time' => 0, 'overdue' => 0, 'created' => 0,
                'focus' => (int) ($focus[$m->id] ?? 0),
                'comments' => (int) ($comments[$m->id] ?? 0),
                'files' => (int) ($files[$m->id] ?? 0),
            ];
        }

        foreach ($tasks as $t) {
            if (isset($stats[$t->created_by])) $stats[$t->created_by]['created']++;
            // Responsáveis: o principal + os extras (sem repetir)
            $who = $t->assignees->pluck('id')->push($t->assignee_id)->filter()->unique()->values();
            if ($who->isEmpty()) continue;
            $done = $t->status === 'done';
            $weight = self::PRIORITY_WEIGHT[$t->priority] ?? 1.0;
            foreach ($who as $uid) {
                if (! isset($stats[$uid])) continue;
                if ($done) {
                    $stats[$uid]['done']++;
                    $stats[$uid]['credit'] += $weight / $who->count();
                    if ($t->due_date) {
                        $stats[$uid]['dated']++;
                        if (CarbonImmutable::parse($t->updated_at)->lte(CarbonImmutable::parse($t->due_date)->endOfDay())) {
                            $stats[$uid]['on_time']++;
                        }
                    }
                } elseif ($t->due_date && CarbonImmutable::parse($t->due_date)->lt($today)) {
                    $stats[$uid]['overdue']++;
                }
            }
        }

        $points = [];
        foreach ($stats as $uid => $s) {
            $points[$uid] = max(0, $s['credit'] * 10 + ($s['focus'] / 3600) * 3 + min($s['comments'], 30) * 0.6
                + $s['files'] * 1.5 + $s['created'] * 0.5 - $s['overdue'] * 2);
        }
        $sum = array_sum($points);
        $n = max(1, count($points));

        $rows = $members->map(function (User $m) use ($stats, $points, $sum) {
            $s = $stats[$m->id];
            return [
                'id' => $m->id,
                'name' => $m->display_name ?: $m->name,
                'avatar' => $m->avatar,
                'share' => $sum > 0 ? $points[$m->id] / $sum * 100 : 0,
                'done' => $s['done'],
                'on_time' => $s['on_time'],
                'dated_done' => $s['dated'],
                'overdue' => $s['overdue'],
                'focus_minutes' => intdiv($s['focus'], 60),
                'comments' => $s['comments'],
                'files' => $s['files'],
                'created' => $s['created'],
            ];
        })->sortByDesc('share')->values()->all();

        $this->roundShares($rows);
        $this->assignPersonas($rows, $sum > 0, (bool) $project->planHolder()?->isBusiness());

        // Equilíbrio: entropia das fatias (100 = todos fizeram o mesmo tanto)
        $balance = 0;
        if ($sum > 0 && $n > 1) {
            $h = 0.0;
            foreach ($points as $p) {
                if ($p > 0) { $q = $p / $sum; $h -= $q * log($q); }
            }
            $balance = (int) round($h / log($n) * 100);
        }

        return [
            'project' => ['id' => $project->id, 'name' => $project->name, 'progress' => (int) $project->progress],
            'balance' => $balance,
            'has_activity' => $sum > 0,
            'totals' => [
                'done' => $tasks->where('status', 'done')->count(),
                'tasks' => $tasks->count(),
                'focus_minutes' => intdiv((int) $focus->sum(), 60),
                'comments' => (int) $comments->sum(),
            ],
            'members' => $rows,
        ];
    }

    /** Arredonda as fatias para inteiros que somam exatamente 100. */
    private function roundShares(array &$rows): void
    {
        if (! $rows || array_sum(array_column($rows, 'share')) <= 0) {
            foreach ($rows as &$r) $r['share'] = 0;
            return;
        }
        $floors = array_map(fn ($r) => (int) floor($r['share']), $rows);
        $left = 100 - array_sum($floors);
        $order = array_keys($rows);
        usort($order, fn ($a, $b) => ($rows[$b]['share'] - $floors[$b]) <=> ($rows[$a]['share'] - $floors[$a]));
        foreach (array_slice($order, 0, $left) as $i) $floors[$i]++;
        foreach ($rows as $i => &$r) $r['share'] = $floors[$i];
    }

    /** Um selo por pessoa; os de "quem mais" vão só para um membro. */
    private function assignPersonas(array &$rows, bool $active, bool $team = false): void
    {
        $n = count($rows);
        $taken = [];
        $top = fn (string $field) => $rows ? array_keys(array_column($rows, $field), max(array_column($rows, $field)))[0] : null;

        $winners = [
            'motor' => $n > 1 && $rows[0]['share'] >= 35 ? 0 : null,
            'foco' => ($i = $top('focus_minutes')) !== null && $rows[$i]['focus_minutes'] > 0 ? $i : null,
            'voz' => ($i = $top('comments')) !== null && $rows[$i]['comments'] > 2 ? $i : null,
        ];

        foreach ($rows as $i => &$r) {
            $key = 'orbita';
            foreach ($winners as $k => $w) {
                if ($w === $i && ! isset($taken[$k])) { $key = $k; $taken[$k] = true; break; }
            }
            if ($key === 'orbita') {
                if ($r['dated_done'] >= 2 && $r['on_time'] === $r['dated_done']) $key = 'prazo';
                elseif ($r['overdue'] >= 2) $key = 'correndo';
                elseif ($active && $n > 1 && $r['share'] < (100 / $n) * 0.3) $key = 'aviao';
            }
            [$title, $desc] = self::PERSONAS[$key];
            if ($team) {
                // Projeto de empresa: "equipe" no lugar de "grupo"
                [$title, $desc] = str_replace(['do grupo', 'Do grupo'], ['da equipe', 'Da equipe'], [$title, $desc]);
            }
            $r['persona'] = ['key' => $key, 'title' => $title, 'desc' => $desc];
        }
    }
}
