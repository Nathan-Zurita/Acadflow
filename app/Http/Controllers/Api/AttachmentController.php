<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Attachment;
use App\Models\Project;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\HeaderUtils;

/**
 * Arquivos do projeto.
 *
 * Até `filesystems.server_upload_max_mb` o arquivo passa pelo servidor (store).
 * Acima disso (plano Business) o navegador pede um link assinado (uploadUrl),
 * envia direto para o storage e confirma (completeUpload): o servidor nunca
 * recebe o arquivo grande.
 */
class AttachmentController extends Controller
{
    public function __construct(private NotificationService $notifications) {}

    public function index(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);

        $attachments = $project->attachments()
            ->with('uploader')
            ->whereNull('attachable_type')
            ->latest()
            ->get()
            ->map(fn($a) => $this->resource($a));

        return response()->json($attachments);
    }

    public function store(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);

        $request->validate([
            'file' => ['required', 'file', 'max:' . ((int) config('filesystems.server_upload_max_mb', 50) * 1024)],
            'task_id' => ['nullable', Rule::exists('tasks', 'id')->where('project_id', $project->id)],
            'name' => ['nullable', 'string', 'max:255'],
        ]);

        $file = $request->file('file');

        if ($error = $this->limitError($project, (int) $file->getSize())) {
            return $error;
        }

        $path = $file->store('attachments/' . $project->id, $this->disk());

        $attachment = $this->persist(
            $request, $project, $path,
            $this->displayName($request->input('name'), $file->getClientOriginalName()),
            $file->getMimeType(), (int) $file->getSize(), $request->integer('task_id') ?: null,
        );

        return response()->json($this->resource($attachment), 201);
    }

    /**
     * POST /projects/{project}/attachments/upload-url — para arquivos acima do
     * que o servidor recebe: confere os limites pelo tamanho declarado e devolve
     * um link assinado para o navegador enviar direto ao storage.
     */
    public function uploadUrl(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);

        $data = $request->validate([
            'file_name' => ['required', 'string', 'max:255'],
            'size' => ['required', 'integer', 'min:1'],
            'mime_type' => ['nullable', 'string', 'max:127'],
            'task_id' => ['nullable', Rule::exists('tasks', 'id')->where('project_id', $project->id)],
            'name' => ['nullable', 'string', 'max:255'],
        ]);

        if ($error = $this->limitError($project, (int) $data['size'])) {
            return $error;
        }

        if (config('filesystems.disks.' . $this->disk() . '.driver') !== 's3') {
            $max = (int) config('filesystems.server_upload_max_mb', 50);

            return response()->json([
                'message' => "Arquivos acima de {$max} MB precisam do armazenamento externo.",
                'limit_reached' => 'file_mb',
            ], 422);
        }

        $extension = strtolower(pathinfo($data['file_name'], PATHINFO_EXTENSION));
        $path = 'attachments/' . $project->id . '/' . Str::random(40)
            . (preg_match('/^[a-z0-9]{1,10}$/', $extension) ? ".{$extension}" : '');
        $mime = ($data['mime_type'] ?? null) ?: 'application/octet-stream';

        $signed = Storage::disk($this->disk())->temporaryUploadUrl($path, now()->addHour(), ['ContentType' => $mime]);

        $token = Str::random(40);
        Cache::put("attachment-upload:{$token}", [
            'project_id' => $project->id,
            'user_id' => $request->user()->id,
            'path' => $path,
            'name' => $this->displayName($data['name'] ?? null, $data['file_name']),
            'mime' => $mime,
            'task_id' => isset($data['task_id']) ? (int) $data['task_id'] : null,
        ], now()->addHours(3));

        // O navegador precisa mandar os mesmos cabeçalhos que foram assinados
        // (menos o Host, que ele mesmo define).
        $headers = collect($signed['headers'])
            ->reject(fn ($v, $k) => strtolower($k) === 'host')
            ->map(fn ($v) => is_array($v) ? implode(', ', $v) : (string) $v);

        return response()->json(['url' => $signed['url'], 'headers' => $headers, 'token' => $token]);
    }

    /**
     * POST /projects/{project}/attachments/complete — o arquivo já está no
     * storage: confere o tamanho real e registra o anexo.
     */
    public function completeUpload(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);

        $data = $request->validate(['token' => ['required', 'string', 'size:40']]);
        $key = "attachment-upload:{$data['token']}";
        $pending = Cache::get($key);

        if (! $pending || $pending['project_id'] !== $project->id || $pending['user_id'] !== $request->user()->id) {
            return response()->json(['message' => 'Este envio expirou. Envie o arquivo de novo.'], 422);
        }

        $disk = Storage::disk($this->disk());
        if (! $disk->exists($pending['path'])) {
            return response()->json(['message' => 'O arquivo não chegou ao armazenamento. Envie de novo.'], 422);
        }

        // Vale o tamanho que chegou, não o que o navegador declarou
        $size = (int) $disk->size($pending['path']);
        if ($error = $this->limitError($project, $size)) {
            $disk->delete($pending['path']);
            Cache::forget($key);

            return $error;
        }

        Cache::forget($key);
        $attachment = $this->persist($request, $project, $pending['path'], $pending['name'], $pending['mime'], $size, $pending['task_id']);

        return response()->json($this->resource($attachment), 201);
    }

    public function view(Project $project, Attachment $attachment)
    {
        $this->authorize('view', $project);

        if ($redirect = $this->directLink($attachment, 'inline')) {
            return $redirect;
        }

        return Storage::disk($this->disk())->response($attachment->path, $attachment->name, [
            'Content-Type'        => $attachment->mime_type,
            'Content-Disposition' => 'inline; filename="' . $attachment->name . '"',
        ]);
    }

    public function download(Project $project, Attachment $attachment)
    {
        $this->authorize('view', $project);

        if ($redirect = $this->directLink($attachment, 'attachment')) {
            return $redirect;
        }

        return Storage::disk($this->disk())->download($attachment->path, $attachment->name);
    }

    public function destroy(Request $request, Project $project, Attachment $attachment): JsonResponse
    {
        $this->authorize('view', $project);

        Storage::disk($this->disk())->delete($attachment->path);
        $attachment->delete();

        return response()->json(null, 204);
    }

    /* ── Apoio ───────────────────────────────────────────────── */

    private function disk(): string
    {
        return config('filesystems.uploads', 'public');
    }

    /**
     * Tamanho por arquivo e espaço total seguem o plano do dono do grupo, ou o da
     * organização nos projetos dela, travados pelo que o armazenamento aceita hoje.
     */
    private function limitError(Project $project, int $bytes): ?JsonResponse
    {
        $owner = $project->planHolder();
        $planMb = $owner?->limitFor('file_mb');
        $storageMb = (int) config('filesystems.upload_max_mb', 50);

        if ($planMb !== null && $planMb <= $storageMb && $bytes > $planMb * 1024 * 1024) {
            return response()->json([
                'message' => "O plano do dono do grupo aceita arquivos de até {$planMb} MB.",
                'limit_reached' => 'file_mb',
            ], 403);
        }

        if ($bytes > $storageMb * 1024 * 1024) {
            return response()->json([
                'message' => "No momento, o armazenamento aceita arquivos de até {$storageMb} MB.",
                'limit_reached' => 'file_mb',
            ], 403);
        }

        $quotaMb = $owner?->limitFor('storage_mb');
        if ($quotaMb !== null && $project->storageUsedBytes() + $bytes > $quotaMb * 1024 * 1024) {
            return response()->json([
                'message' => "Os grupos deste dono já usam todo o espaço do plano ({$quotaMb} MB). Apague arquivos antigos ou faça upgrade.",
                'limit_reached' => 'storage_mb',
            ], 403);
        }

        return null;
    }

    private function displayName(?string $custom, string $original): string
    {
        $extension = pathinfo($original, PATHINFO_EXTENSION);

        return $custom
            ? ($extension ? rtrim($custom, '.') . '.' . $extension : $custom)
            : $original;
    }

    private function persist(Request $request, Project $project, string $path, string $name, ?string $mime, int $size, ?int $taskId): Attachment
    {
        $attachment = Attachment::create([
            'project_id' => $project->id,
            'uploaded_by' => $request->user()->id,
            'attachable_type' => $taskId ? 'App\\Models\\Task' : null,
            'attachable_id' => $taskId,
            'name' => $name,
            'path' => $path,
            'mime_type' => $mime,
            'size' => $size,
        ]);

        $attachment->load('uploader');

        // notificar membros do projeto (exceto quem fez upload)
        $members = $project->members()
            ->where('users.id', '!=', $request->user()->id)
            ->get();

        $uploaderName = $request->user()->name;
        $this->notifications->notifyMany(
            $members,
            'file_uploaded',
            'Novo arquivo enviado',
            "{$uploaderName} enviou \"{$name}\" em {$project->name}",
            ['project_id' => $project->id, 'attachment_id' => $attachment->id],
        );

        return $attachment;
    }

    /**
     * Arquivo grande no storage externo: o navegador baixa direto de lá por um
     * link assinado curto, em vez de o servidor repassar centenas de MB.
     */
    private function directLink(Attachment $attachment, string $disposition): ?RedirectResponse
    {
        if (config('filesystems.disks.' . $this->disk() . '.driver') !== 's3'
            || $attachment->size <= (int) config('filesystems.server_upload_max_mb', 50) * 1024 * 1024) {
            return null;
        }

        $fallback = preg_replace('/[^A-Za-z0-9._ -]/', '_', Str::ascii($attachment->name)) ?: 'arquivo';

        return redirect()->away(Storage::disk($this->disk())->temporaryUrl($attachment->path, now()->addMinutes(10), [
            'ResponseContentDisposition' => HeaderUtils::makeDisposition($disposition, $attachment->name, $fallback),
            'ResponseContentType' => $attachment->mime_type ?: 'application/octet-stream',
        ]));
    }

    private function resource(Attachment $a): array
    {
        return [
            'id' => $a->id,
            'name' => $a->name,
            'mime_type' => $a->mime_type,
            'size' => $a->size,
            'url' => $a->url,
            'uploader' => $a->uploader ? ['id' => $a->uploader->id, 'name' => $a->uploader->name] : null,
            'created_at' => $a->created_at,
        ];
    }
}
