<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Attachment;
use App\Models\Project;
use App\Services\NotificationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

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
            'file' => ['required', 'file', 'max:51200'],
            'task_id' => ['nullable', Rule::exists('tasks', 'id')->where('project_id', $project->id)],
            'name' => ['nullable', 'string', 'max:255'],
        ]);

        $file = $request->file('file');

        // Tamanho por arquivo e espaço total seguem o plano do dono do grupo, ou o
        // da organização nos projetos dela (o armazenamento grátis do Supabase é
        // de 1 GB para o sistema todo).
        $owner  = $project->planHolder();
        $fileMb = $owner->limitFor('file_mb');
        if ($fileMb !== null && $file->getSize() > $fileMb * 1024 * 1024) {
            return response()->json([
                'message' => "O plano do dono do grupo aceita arquivos de até {$fileMb} MB.",
                'limit_reached' => 'file_mb',
            ], 403);
        }

        $storageMb = $owner->limitFor('storage_mb');
        if ($storageMb !== null && $project->storageUsedBytes() + $file->getSize() > $storageMb * 1024 * 1024) {
            return response()->json([
                'message' => "Os grupos deste dono já usam todo o espaço do plano ({$storageMb} MB). Apague arquivos antigos ou faça upgrade.",
                'limit_reached' => 'storage_mb',
            ], 403);
        }

        $path = $file->store('attachments/' . $project->id, config('filesystems.uploads', 'public'));

        $customName = $request->input('name');
        $extension  = $file->getClientOriginalExtension();
        $displayName = $customName
            ? ($extension ? rtrim($customName, '.') . '.' . $extension : $customName)
            : $file->getClientOriginalName();

        $attachment = Attachment::create([
            'project_id' => $project->id,
            'uploaded_by' => $request->user()->id,
            'attachable_type' => $request->task_id ? 'App\\Models\\Task' : null,
            'attachable_id' => $request->task_id,
            'name' => $displayName,
            'path' => $path,
            'mime_type' => $file->getMimeType(),
            'size' => $file->getSize(),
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
            "{$uploaderName} enviou \"{$displayName}\" em {$project->name}",
            ['project_id' => $project->id, 'attachment_id' => $attachment->id],
        );

        return response()->json($this->resource($attachment), 201);
    }

    public function view(Project $project, Attachment $attachment)
    {
        $this->authorize('view', $project);

        return Storage::disk(config('filesystems.uploads', 'public'))->response($attachment->path, $attachment->name, [
            'Content-Type'        => $attachment->mime_type,
            'Content-Disposition' => 'inline; filename="' . $attachment->name . '"',
        ]);
    }

    public function download(Project $project, Attachment $attachment)
    {
        $this->authorize('view', $project);

        return Storage::disk(config('filesystems.uploads', 'public'))->download($attachment->path, $attachment->name);
    }

    public function destroy(Request $request, Project $project, Attachment $attachment): JsonResponse
    {
        $this->authorize('view', $project);

        Storage::disk(config('filesystems.uploads', 'public'))->delete($attachment->path);
        $attachment->delete();

        return response()->json(null, 204);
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
