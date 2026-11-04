<?php

namespace App\Http\Controllers\Api;

use App\Events\ProjectMessageSent;
use App\Http\Controllers\Controller;
use App\Models\Attachment;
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
 * A mensagem pode citar uma tarefa do mesmo projeto, que vira um cartão clicável,
 * e levar um anexo (foto ou arquivo). O anexo sobe antes pelo fluxo de Arquivos
 * (POST /attachments, com os limites do plano do dono) e chega aqui só pelo id.
 */
class ProjectMessageController extends Controller
{
    private const PER_PAGE = 40;

    private const WITH = [
        'user:id,name,display_name,avatar',
        'task:id,project_id,title,status',
        'attachment:id,project_id,name,path,mime_type,size',
    ];

    /** GET ?before={id} — 40 por página, mais antigas primeiro no retorno. */
    public function index(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);
        $before = (int) $request->query('before', 0);

        $rows = $project->messages()
            ->with(self::WITH)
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
            // Com anexo, o texto é opcional
            'body' => ['nullable', 'required_without:attachment_id', 'string', 'max:2000'],
            'task_id' => ['nullable', 'integer', Rule::exists('tasks', 'id')->where('project_id', $project->id)],
            'attachment_id' => ['nullable', 'integer', Rule::exists('attachments', 'id')->where('project_id', $project->id)],
        ], [
            'body.required_without' => 'Escreva uma mensagem.',
            'body.max' => 'A mensagem pode ter até 2000 caracteres.',
            'task_id.exists' => 'Essa tarefa não é deste projeto.',
            'attachment_id.exists' => 'Esse arquivo não é deste projeto.',
        ]);

        $body = trim((string) ($data['body'] ?? ''));
        $attachmentId = $data['attachment_id'] ?? null;
        abort_if($body === '' && ! $attachmentId, 422, 'Escreva uma mensagem.');

        $message = $project->messages()->create([
            'user_id' => $request->user()->id,
            'body' => $body,
            'task_id' => $data['task_id'] ?? null,
            'attachment_id' => $attachmentId,
        ]);
        $message->load(self::WITH);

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
        $file = $m->attachment instanceof Attachment && $m->attachment->project_id === $m->project_id ? $m->attachment : null;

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
            // Mesma URL que a tela de Arquivos usa para abrir o anexo
            'attachment' => $file ? [
                'id' => $file->id,
                'name' => $file->name,
                'mime_type' => $file->mime_type,
                'size' => (int) $file->size,
                'url' => $file->url,
                'is_image' => $this->isImage($file->mime_type),
            ] : null,
            'mine' => $userId !== null && $m->user_id === $userId,
        ];
    }

    /** Imagem que o navegador mostra como miniatura (HEIC/TIFF viram cartão de arquivo). */
    private function isImage(?string $mime): bool
    {
        $mime = strtolower((string) $mime);

        return str_starts_with($mime, 'image/')
            && ! in_array($mime, ['image/heic', 'image/heif', 'image/tiff', 'image/vnd.adobe.photoshop'], true);
    }
}
