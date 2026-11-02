<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Task;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Torre de entregas: cada tarefa concluída no semestre (nos projetos do
 * usuário) vira um bloco, do mais antigo (base) ao mais novo (topo). Os blocos
 * do próprio usuário vêm marcados. Mesmo semestre e mesmo critério de
 * conclusão (updated_at das tarefas em "done") da retrospectiva.
 */
class TowerController extends Controller
{
    private const LIMIT = 360;

    public function __invoke(Request $request): JsonResponse
    {
        $user = $request->user();
        $now = CarbonImmutable::now();
        $start = $now->month >= 7 ? $now->setDate($now->year, 7, 1)->startOfDay() : $now->startOfYear();
        $label = ($now->month >= 7 ? '2º' : '1º').' semestre de '.$now->year;

        $projects = $user->projects()->get(['projects.id', 'projects.name']);

        $tasks = Task::whereIn('project_id', $projects->pluck('id'))
            ->where('status', 'done')
            ->whereBetween('updated_at', [$start, $now])
            ->with('assignees:users.id')
            ->orderByDesc('updated_at')
            ->limit(self::LIMIT)
            ->get(['id', 'project_id', 'title', 'priority', 'assignee_id', 'updated_at'])
            ->reverse()->values();

        $blocks = $tasks->map(fn (Task $t) => [
            'id' => $t->id,
            'title' => $t->title,
            'project_id' => $t->project_id,
            'priority' => $t->priority,
            'done_at' => $t->updated_at?->toIso8601String(),
            'mine' => $t->assignee_id === $user->id || $t->assignees->contains('id', $user->id),
        ]);

        return response()->json([
            'period' => $label,
            'projects' => $projects->map(fn ($p) => ['id' => $p->id, 'name' => $p->name])->values(),
            'blocks' => $blocks,
            'mine' => $blocks->where('mine', true)->count(),
        ]);
    }
}
