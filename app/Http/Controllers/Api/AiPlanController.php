<?php

namespace App\Http\Controllers\Api;

use App\Events\TaskChanged;
use App\Http\Controllers\Controller;
use App\Http\Resources\TaskResource;
use App\Models\Project;
use App\Services\AiPlanService;
use App\Services\PdfPageCounter;
use App\Services\ProjectService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use RuntimeException;

class AiPlanController extends Controller
{
    public function __construct(
        private AiPlanService $aiPlan,
        private ProjectService $projectService,
        private PdfPageCounter $pdfPages,
    ) {}

    /** Gera um preview do plano (NÃO cria nada ainda). */
    public function generate(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);

        $data = $request->validate([
            'content'  => ['nullable', 'string', 'max:50000'],
            'file'     => ['nullable', 'file', 'mimetypes:application/pdf', 'max:20480'],
            'due_date' => ['nullable', 'date'],
        ]);

        if (empty($data['content']) && ! $request->hasFile('file')) {
            return response()->json(['message' => 'Envie o enunciado em texto ou anexe um PDF.'], 422);
        }

        // Limite mensal de IA por plano (config/plans.php → ai_per_month).
        // Projeto de organização no Business: usa a cota compartilhada dela (o
        // plano do dono da organização); nos demais, a cota de quem usa.
        $user   = $request->user();
        $period = now()->format('Y-m');
        $org    = $project->organization;
        $pool   = $org && $org->isBusiness() ? $org : null;
        $holder = $pool ? $pool->owner : $user;
        $used   = $pool ? $pool->aiUsed() : ($user->ai_usage_period === $period ? (int) $user->ai_usage_count : 0);
        if (! $holder->withinLimit('ai_per_month', $used)) {
            return response()->json([
                'message' => match (true) {
                    $pool !== null => 'A organização usou toda a cota de IA deste mês. Ela volta no começo do próximo mês.',
                    $holder->limitFor('ai_per_month') === 0 => 'A IA que monta o plano do trabalho faz parte dos planos Pro Grupo, Ultra Grupo e Business. Faça upgrade para usar.',
                    default => 'Você atingiu o limite de usos de IA do seu plano neste mês. Faça upgrade para continuar.',
                },
                'limit_reached' => 'ai_per_month',
            ], 403);
        }

        $pdfBase64 = null;
        if ($request->hasFile('file')) {
            $path = $request->file('file')->getRealPath();

            // Cada página vira tokens na IA: o plano define quantas cabem.
            // PDF que não dá para contar segue (a própria IA recusa acima de 100).
            $maxPages = $holder->limitFor('ai_pdf_pages');
            $pages    = $maxPages === null ? null : $this->pdfPages->count($path);
            if ($pages !== null && $pages > $maxPages) {
                return response()->json([
                    'message' => "Este PDF tem {$pages} páginas e o seu plano aceita até {$maxPages} na IA. Envie só as páginas do enunciado ou faça upgrade.",
                    'limit_reached' => 'ai_pdf_pages',
                ], 403);
            }

            $pdfBase64 = base64_encode(file_get_contents($path));
        }

        try {
            $tasks = $this->aiPlan->generatePlan(
                $project,
                $data['content'] ?? null,
                $pdfBase64,
                $data['due_date'] ?? null,
            );
        } catch (RuntimeException $e) {
            return response()->json(['message' => $e->getMessage()], 422);
        }

        // Só conta usos que geraram plano (falha da IA não consome a cota).
        ($pool ?? $user)->forceFill(['ai_usage_period' => $period, 'ai_usage_count' => $used + 1])->save();

        return response()->json(['tasks' => $tasks]);
    }

    /** Cria de verdade as tarefas do plano (já revisado pelo usuário). */
    public function apply(Request $request, Project $project): JsonResponse
    {
        $this->authorize('view', $project);

        $columnKeys = $project->columns()->pluck('key')->all();

        $data = $request->validate([
            'tasks'                 => ['required', 'array', 'min:1', 'max:50'],
            'tasks.*.title'         => ['required', 'string', 'max:255'],
            'tasks.*.description'   => ['nullable', 'string'],
            'tasks.*.status'        => ['required', \Illuminate\Validation\Rule::in($columnKeys)],
            'tasks.*.priority'      => ['required', 'in:low,medium,high,urgent'],
            'tasks.*.due_date'      => ['nullable', 'date'],
            'tasks.*.assignee_id'   => ['nullable', 'integer', \Illuminate\Validation\Rule::exists('project_members', 'user_id')->where('project_id', $project->id)],
            'tasks.*.subtasks'      => ['nullable', 'array'],
            'tasks.*.subtasks.*'    => ['string', 'max:255'],
        ]);

        $created = [];

        foreach ($data['tasks'] as $item) {
            $maxPos = $project->tasks()->where('status', $item['status'])->max('position') ?? -1;

            $task = $project->tasks()->create([
                'assignee_id' => $item['assignee_id'] ?? null,
                'created_by'  => $request->user()->id,
                'title'       => $item['title'],
                'description' => $item['description'] ?? null,
                'status'      => $item['status'],
                'priority'    => $item['priority'],
                'due_date'    => $item['due_date'] ?? null,
                'position'    => $maxPos + 1,
            ]);

            if (! empty($item['assignee_id'])) {
                $task->assignees()->sync([$item['assignee_id']]);
            }

            foreach (array_values($item['subtasks'] ?? []) as $i => $sub) {
                $task->checklists()->create(['title' => $sub, 'completed' => false, 'position' => $i]);
            }

            $task->load(['assignee', 'assignees', 'tags', 'checklists', 'timeLogs']);
            app(\App\Services\WebhookService::class)->dispatch($project, 'task_created', \App\Services\WebhookService::taskPayload($task));
            $resource = (new TaskResource($task))->resolve();

            try {
                broadcast(new TaskChanged($project->id, 'created', $resource));
            } catch (\Throwable $e) {
                Log::warning('TaskChanged broadcast failed: ' . $e->getMessage());
            }

            $created[] = $resource;
        }

        $project->recalculateProgress();
        $this->projectService->broadcastDashboardStale($project);
        $this->projectService->logActivity(
            $project,
            $request->user(),
            'created_task',
            'Project',
            $project->id,
            ['ai_plan' => count($created)],
        );

        return response()->json(['tasks' => $created], 201);
    }
}
