<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\Task;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

/**
 * "Cutucão": um membro dá um empurrãozinho em quem está com a tarefa. Os
 * responsáveis (menos quem cutucou) recebem uma notificação divertida; no
 * Kanban, quem estiver online vê o cartão tremer (aviso direto entre os
 * navegadores). Uma vez a cada 3 horas por pessoa e tarefa, para não virar spam.
 */
class TaskNudgeController extends Controller
{
    private const COOLDOWN_HOURS = 3;

    public function __invoke(Request $request, Project $project, Task $task, NotificationService $notifications): JsonResponse
    {
        $this->authorize('view', $project);
        $me = $request->user();
        abort_if($task->status === 'done', 422, 'Essa tarefa já foi concluída.');

        $targets = $task->assignees()->pluck('users.id')->push($task->assignee_id)
            ->filter()->unique()->reject(fn ($id) => $id === $me->id)->values();
        abort_if($targets->isEmpty(), 422, 'Essa tarefa não tem mais ninguém para cutucar.');

        // Cache::add só grava se a chave ainda não existe: segura o spam
        $key = "nudge:{$me->id}:{$task->id}";
        abort_unless(Cache::add($key, true, now()->addHours(self::COOLDOWN_HOURS)), 429, 'Você já cutucou essa tarefa há pouco. Dá um tempinho.');

        $who = $me->display_name ?: strtok((string) $me->name, ' ');
        $overdue = $task->due_date && $task->due_date->isPast() && ! $task->due_date->isToday();
        $lines = $overdue
            ? ['"%s" está atrasada. Bora resolver?', '"%s" passou do prazo. O grupo conta com você!', 'Psiu… "%s" está te esperando faz tempo.']
            : ['"%s" está esperando por você.', 'Que tal dar uma atenção para "%s"?', 'Lembrete amigo: "%s" é com você.'];
        $message = sprintf($lines[array_rand($lines)], $task->title);

        foreach ($targets as $id) {
            $notifications->notify($id, 'task_nudge', "{$who} te deu um cutucão", $message, [
                'project_id' => $project->id,
                'task_id' => $task->id,
                'by' => $me->id,
            ]);
        }

        return response()->json(['nudged' => $targets->count()]);
    }
}
