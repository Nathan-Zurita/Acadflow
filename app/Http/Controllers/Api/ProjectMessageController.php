<?php

namespace App\Http\Controllers\Api;

use App\Events\ProjectMessageSent;
use App\Http\Controllers\Controller;
use App\Models\Project;
use App\Models\ProjectColumn;
use App\Models\ProjectMessage;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;

/**
 * "Conversa do grupo": uma conversa por projeto, ao vivo, entre os membros.
 * A mensagem pode citar uma tarefa do mesmo projeto, que vira um cartão clicável.
 */
class ProjectMessageController extends Controller
{
    private const PER_PAGE = 40;

    /** GET ?before={id} — 40 por página, mais antigas primeiro no retorno. */
    public function index(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);
        $before = (int) $request->query('before', 0);

        $rows = $project->messages()
            ->with(['user:id,name,display_name,avatar', 'task:id,project_id,title,status'])
            ->when($before > 0, fn ($q) => $q->where('id', '<', $before))
            ->orderByDesc('id')
            ->limit(self::PER_PAGE + 1)
            ->get();

        $hasMore = $rows->count() > self::PER_PAGE;
        $columns = $this->columnsByKey($project);
        $userId = $request->user()->id;

        $messages = $rows->take(self::PER_PAGE)->reverse()->values()
            ->map(fn (ProjectMessage $m) => $this->payload($m, $columns, $userId));

        return response()->json(['messages' => $messages, 'has_more' => $hasMore]);
    }

    public function store(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);

        $data = $request->validate([
            'body' => ['required', 'string', 'min:1', 'max:2000'],
            'task_id' => ['nullable', 'integer', Rule::exists('tasks', 'id')->where('project_id', $project->id)],
        ], [
            'body.required' => 'Escreva uma mensagem.',
            'body.max' => 'A mensagem pode ter até 2000 caracteres.',
            'task_id.exists' => 'Essa tarefa não é deste projeto.',
        ]);

        $body = trim($data['body']);
        abort_if($body === '', 422, 'Escreva uma mensagem.');

        $message = $project->messages()->create([
            'user_id' => $request->user()->id,
            'body' => $body,
            'task_id' => $data['task_id'] ?? null,
        ]);
        $message->load(['user:id,name,display_name,avatar', 'task:id,project_id,title,status']);

        $columns = $this->columnsByKey($project);

        try {
            // Para os outros, "mine" é recalculado no cliente pelo user.id
            broadcast(new ProjectMessageSent($project->id, $this->payload($message, $columns, null)));
        } catch (\Throwable $e) {
            Log::warning('ProjectMessageSent broadcast failed: ' . $e->getMessage());
        }

        return response()->json($this->payload($message, $columns, $request->user()->id), 201);
    }

    /** @return Collection<string, ProjectColumn> */
    private function columnsByKey(Project $project): Collection
    {
        return $project->columns()->get(['key', 'label', 'color'])->keyBy('key');
    }

    /** @return array<string, mixed> */
    private function payload(ProjectMessage $m, Collection $columns, ?int $userId): array
    {
        $user = $m->user;
        $task = $m->task && $m->task->project_id === $m->project_id ? $m->task : null;
        $column = $task ? $columns->get($task->status) : null;

        return [
            'id' => $m->id,
            'body' => $m->body,
            'created_at' => $m->created_at?->toIso8601String(),
            'user' => $user instanceof User ? [
                'id' => $user->id,
                'name' => $user->display_name ?: $user->name,
                'avatar' => $user->avatar,
            ] : null,
            'task' => $task ? [
                'id' => $task->id,
                'title' => $task->title,
                'status' => $task->status,
                'column_label' => $column?->label ?? $task->status,
                'column_color' => $column?->color,
            ] : null,
            'mine' => $userId !== null && $m->user_id === $userId,
        ];
    }
}
