<?php

namespace App\Services;

use App\Events\DashboardStale;
use App\Events\ProjectMembersChanged;
use App\Models\ActivityLog;
use App\Models\Project;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Support\Arr;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;

class ProjectService
{
    public function createProject(User $owner, array $data): Project
    {
        $project = Project::create([
            'owner_id' => $owner->id,
            'organization_id' => $data['organization_id'] ?? null,
            'name' => $data['name'],
            'description' => $data['description'] ?? null,
            'category' => $data['category'] ?? null,
            'status' => $data['status'] ?? 'planning',
            'deadline' => $data['deadline'] ?? null,
        ]);

        $project->members()->attach($owner->id, ['role' => 'leader']);

        // Cria as colunas padrão do Kanban para o projeto.
        $project->seedDefaultColumns();

        return $project;
    }

    public function updateProject(Project $project, array $data): Project
    {
        // Campos opcionais podem ser apagados (enviar vazio/null limpa o valor);
        // name e status são obrigatórios na tabela, então null = "não alterar".
        $fields = Arr::only($data, ['description', 'category', 'deadline']);
        foreach (['name', 'status'] as $required) {
            if (isset($data[$required])) {
                $fields[$required] = $data[$required];
            }
        }
        $project->update($fields);

        return $project->fresh();
    }

    public function addMember(Project $project, int $userId, string $role = 'member'): void
    {
        if (! $project->members()->where('user_id', $userId)->exists()) {
            $project->members()->attach($userId, ['role' => $role]);
        }
    }

    public function removeMember(Project $project, int $userId): void
    {
        $project->members()->detach($userId);
    }

    public function getRiskLevel(Project $project): string
    {
        $score = 0;

        $overdueTasks = $project->tasks()
            ->where('status', '!=', 'done')
            ->where('due_date', '<', now())
            ->count();

        $totalTasks = $project->tasks()->count();

        if ($overdueTasks > 0 && $totalTasks > 0) {
            $overdueRatio = $overdueTasks / $totalTasks;
            if ($overdueRatio > 0.5) {
                $score += 3;
            } elseif ($overdueRatio > 0.2) {
                $score += 2;
            } else {
                $score += 1;
            }
        }

        if ($project->deadline) {
            $daysLeft = now()->diffInDays($project->deadline, false);
            if ($daysLeft < 0) {
                $score += 3;
            } elseif ($daysLeft < 7) {
                $score += 2;
            } elseif ($daysLeft < 14) {
                $score += 1;
            }
        }

        if ($project->progress < 30 && $project->deadline) {
            $totalDays = $project->created_at->diffInDays($project->deadline);
            $elapsed = $project->created_at->diffInDays(now());
            if ($totalDays > 0 && ($elapsed / $totalDays) > 0.5) {
                $score += 2;
            }
        }

        return match(true) {
            $score >= 5 => 'high',
            $score >= 3 => 'medium',
            default => 'low',
        };
    }

    public function getMemberStats(Project $project): Collection
    {
        return $project->members->map(function (User $user) use ($project) {
            $tasks = $project->tasks()->where('assignee_id', $user->id);
            $total = $tasks->count();
            $done = (clone $tasks)->where('status', 'done')->count();
            $overdue = (clone $tasks)
                ->where('status', '!=', 'done')
                ->where('due_date', '<', now())
                ->count();

            $score = $this->calculateProductivityScore($total, $done, $overdue);

            return [
                'user' => $user,
                'total_tasks' => $total,
                'completed_tasks' => $done,
                'overdue_tasks' => $overdue,
                'participation' => $project->tasks()->count() > 0
                    ? round(($total / $project->tasks()->count()) * 100)
                    : 0,
                'score' => $score,
                'grade' => $this->scoreToGrade($score),
            ];
        });
    }

    private function calculateProductivityScore(int $total, int $done, int $overdue): int
    {
        if ($total === 0) return 50;
        $base = ($done / $total) * 100;
        $penalty = ($overdue / $total) * 30;
        return (int) max(0, min(100, $base - $penalty));
    }

    private function scoreToGrade(int $score): string
    {
        return match(true) {
            $score >= 85 => 'A',
            $score >= 70 => 'B',
            $score >= 50 => 'C',
            default => 'D',
        };
    }

    public function logActivity(Project $project, User $user, string $action, ?string $subjectType = null, ?int $subjectId = null, ?array $data = null): void
    {
        ActivityLog::create([
            'project_id' => $project->id,
            'user_id' => $user->id,
            'action' => $action,
            'subject_type' => $subjectType,
            'subject_id' => $subjectId,
            'data' => $data,
        ]);
    }

    /** IDs de todos os usuários afetados pelo projeto (membros + owner). */
    public function affectedUserIds(Project $project): Collection
    {
        $project->loadMissing('members');

        return $project->members->pluck('id')
            ->push($project->owner_id)
            ->filter()
            ->unique()
            ->values();
    }

    /** Invalida o cache de dashboard de todos os usuários do projeto. */
    public function clearDashboardCaches(Project $project): void
    {
        foreach ($this->affectedUserIds($project) as $userId) {
            Cache::forget("dashboard:{$userId}");
        }
    }

    /**
     * Invalida o cache e avisa (via WebSocket) todos os usuários do projeto
     * para refazerem o fetch do dashboard / minhas tarefas.
     */
    public function broadcastDashboardStale(Project $project): void
    {
        $this->broadcastDashboardStaleForUsers($this->affectedUserIds($project));
    }

    /** Igual ao acima, mas para um conjunto explícito de usuários (ex.: membro removido). */
    public function broadcastDashboardStaleForUsers($userIds): void
    {
        foreach (collect($userIds)->filter()->unique() as $userId) {
            Cache::forget("dashboard:{$userId}");
            try {
                broadcast(new DashboardStale((int) $userId));
            } catch (\Throwable $e) {
                \Log::warning('DashboardStale broadcast failed: ' . $e->getMessage());
            }
        }
    }

    /** Emite a lista de membros atualizada no canal do projeto. */
    public function broadcastMembersChanged(Project $project): void
    {
        $project->load('members', 'owner');

        $members = $project->members->map(fn(User $m) => [
            'id'     => $m->id,
            'name'   => $m->name,
            'email'  => $m->email,
            'avatar' => $m->avatar,
            'role'   => $m->pivot->role,
        ])->values()->all();

        try {
            broadcast(new ProjectMembersChanged($project->id, $members));
        } catch (\Throwable $e) {
            \Log::warning('ProjectMembersChanged broadcast failed: ' . $e->getMessage());
        }
    }
}
