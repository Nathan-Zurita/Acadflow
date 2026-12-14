<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Meeting;
use App\Models\Project;
use App\Models\Task;
use App\Support\ProjectPace;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * "Hoje" (Início do celular e quadro do Início no computador): numa chamada só, o que pede atenção agora
 * além das suas tarefas: entregas chegando, o que espera a sua aprovação e as
 * próximas reuniões dos seus grupos.
 *
 * Com `?projects=1` vem também a carteira de projetos (progresso, atrasos e
 * ritmo de cada um), usada pelo painel do computador que mostra a tabela de
 * projetos. Sem o parâmetro a resposta fica leve, como o celular precisa.
 */
class TodayController extends Controller
{
    public function __invoke(Request $request): JsonResponse
    {
        $user = $request->user();
        $today = CarbonImmutable::today();
        $projectIds = $user->projects()->pluck('projects.id');

        // Entregas: projetos não concluídos com prazo vencido ou nos próximos 7 dias
        $deliveries = $this->withSummary(Project::whereIn('id', $projectIds), $today)
            ->where('status', '!=', 'completed')
            ->whereNotNull('deadline')
            ->where('deadline', '<=', $today->addDays(7))
            ->orderBy('deadline')
            ->limit(5)
            ->get()
            ->filter(fn (Project $p) => $p->progress < 100)
            ->map(fn (Project $p) => $this->summary($p))
            ->values();

        // Esperando a sua aprovação: onde você é dono ou líder
        $ledIds = $user->projects()->wherePivot('role', 'leader')->pluck('projects.id')
            ->merge(Project::where('owner_id', $user->id)->pluck('id'))->unique();
        $approvals = Task::with(['project:id,name', 'assignee:id,name,display_name'])
            ->whereIn('project_id', $ledIds)
            ->where(fn ($q) => $q->where('approval_status', 'pending')
                ->orWhere(fn ($q) => $q->where('status', 'review')->whereNull('approval_status')))
            ->latest('updated_at')
            ->limit(10)
            ->get()
            ->map(fn (Task $t) => [
                'id' => $t->id,
                'title' => $t->title,
                'project' => ['id' => $t->project->id, 'name' => $t->project->name],
                'who' => $t->assignee ? ($t->assignee->display_name ?: $t->assignee->name) : null,
            ]);

        // Próximas reuniões (de agora até 7 dias)
        $meetings = Meeting::with('project:id,name')
            ->whereIn('project_id', $projectIds)
            ->whereBetween('scheduled_at', [now()->subHour(), now()->addDays(7)])
            ->orderBy('scheduled_at')
            ->limit(5)
            ->get()
            ->map(fn (Meeting $m) => [
                'id' => $m->id,
                'title' => $m->title,
                'scheduled_at' => $m->scheduled_at->toIso8601String(),
                'location' => $m->location,
                'project' => ['id' => $m->project->id, 'name' => $m->project->name],
            ]);

        $response = compact('deliveries', 'approvals', 'meetings');

        // Carteira de projetos: todos os seus grupos em andamento (cancelados ficam de fora)
        if ($request->boolean('projects')) {
            $response['projects'] = $this->withSummary(Project::whereIn('id', $projectIds), $today)
                ->where('status', '!=', 'cancelled')
                ->orderByRaw('CASE WHEN deadline IS NULL THEN 1 ELSE 0 END')
                ->orderBy('deadline')
                ->limit(30)
                ->get()
                ->map(fn (Project $p) => $this->summary($p) + [
                    'status' => $p->status,
                    'is_leader' => $ledIds->contains($p->id),
                ])
                ->values();
        }

        return response()->json($response);
    }

    /** Contagens de tarefas e membros que o resumo de cada projeto mostra. */
    private function withSummary(Builder $query, CarbonImmutable $today): Builder
    {
        return $query
            ->with('members:id,name,display_name,avatar')
            ->withCount([
                'tasks as total_tasks',
                'tasks as done_tasks' => fn ($q) => $q->where('status', 'done'),
                'tasks as review_tasks' => fn ($q) => $q->where('status', 'review'),
                'tasks as open_tasks' => fn ($q) => $q->where('status', '!=', 'done'),
                'tasks as late_tasks' => fn ($q) => $q->where('status', '!=', 'done')->whereNotNull('due_date')->where('due_date', '<', $today),
            ]);
    }

    /** @return array<string, mixed> */
    private function summary(Project $p): array
    {
        return [
            'id' => $p->id,
            'name' => $p->name,
            'deadline' => $p->deadline?->toDateString(),
            'progress' => (int) $p->progress,
            'total_tasks' => $p->total_tasks,
            'done_tasks' => $p->done_tasks,
            'review_tasks' => $p->review_tasks,
            'open_tasks' => $p->open_tasks,
            'late_tasks' => $p->late_tasks,
            // Ritmo do grupo: prazo que já passou x trabalho feito (No ritmo / N dias atrás / adiantados)
            'pace' => ProjectPace::for($p),
            'members' => $p->members->take(5)->map(fn ($u) => [
                'id' => $u->id,
                'name' => $u->display_name ?: $u->name,
                'avatar' => $u->avatar,
            ])->values(),
        ];
    }
}
