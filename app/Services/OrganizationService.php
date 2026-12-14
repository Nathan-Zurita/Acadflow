<?php

namespace App\Services;

use App\Models\Organization;
use App\Models\OrganizationMember;
use App\Models\Project;
use App\Models\Task;
use App\Models\User;
use Illuminate\Support\Facades\DB;

/**
 * Regras da organização (Business) que mexem em várias tabelas de uma vez:
 * criar (levando os projetos do dono), entrar e sair (os projetos e as tarefas
 * ficam com a organização, não vão embora com a pessoa).
 */
class OrganizationService
{
    public function __construct(
        private ProjectService $projects,
        private NotificationService $notifications,
    ) {}

    /** Cria a organização; os projetos pessoais do dono passam a ser dela. */
    public function create(User $owner, string $name): Organization
    {
        return DB::transaction(function () use ($owner, $name) {
            $org = Organization::create(['name' => $name, 'owner_id' => $owner->id]);
            $org->memberships()->create(['user_id' => $owner->id, 'role' => Organization::ROLE_OWNER]);
            $owner->ownedProjects()->whereNull('organization_id')->update(['organization_id' => $org->id]);

            return $org;
        });
    }

    public function addMember(Organization $org, User $user, string $role): OrganizationMember
    {
        $member = $org->memberships()->create(['user_id' => $user->id, 'role' => $role]);
        // Convites ainda abertos para o mesmo e-mail perdem o sentido
        $org->invitations()->whereRaw('LOWER(email) = ?', [mb_strtolower($user->email)])->delete();

        return $member;
    }

    /**
     * Tira a pessoa da organização. O que é da organização fica nela:
     * - projetos que a pessoa criou passam para `$transferTo` (ou para o dono);
     * - tarefas abertas dela passam para `$transferTo`, ou ficam sem responsável;
     * - ela sai de todos os projetos da organização.
     * Os projetos pessoais dela continuam com ela.
     */
    public function removeMember(Organization $org, User $user, ?User $transferTo = null): void
    {
        $heir = $transferTo ?? $org->owner;
        $orgProjectIds = $org->projects()->pluck('id');

        $affected = DB::transaction(function () use ($org, $user, $transferTo, $heir, $orgProjectIds) {
            // Projetos que a pessoa criou: o herdeiro vira dono e líder
            foreach (Project::whereIn('id', $orgProjectIds)->where('owner_id', $user->id)->get() as $project) {
                $project->update(['owner_id' => $heir->id]);
                $this->ensureMember($project, $heir, 'leader');
            }

            // Tarefas abertas dela: passam adiante ou ficam sem responsável
            $tasks = Task::whereIn('project_id', $orgProjectIds)
                ->where('status', '!=', 'done')
                ->where(fn ($q) => $q->where('assignee_id', $user->id)
                    ->orWhereHas('assignees', fn ($a) => $a->where('users.id', $user->id)))
                ->get();
            foreach ($tasks as $task) {
                if ($transferTo) {
                    $this->ensureMember($task->project, $transferTo, 'member');
                    $task->assignees()->syncWithoutDetaching([$transferTo->id]);
                }
                $task->assignees()->detach($user->id);
                if ($task->assignee_id === $user->id) {
                    $task->forceFill(['assignee_id' => $transferTo?->id])->save();
                }
            }

            // Sai de todos os projetos da organização
            $projectIds = DB::table('project_members')->whereIn('project_id', $orgProjectIds)
                ->where('user_id', $user->id)->pluck('project_id');
            DB::table('project_members')->whereIn('project_id', $projectIds)->where('user_id', $user->id)->delete();

            $org->memberships()->where('user_id', $user->id)->delete();

            return $projectIds;
        });

        foreach (Project::whereIn('id', $affected)->get() as $project) {
            $this->projects->broadcastMembersChanged($project);
            $this->projects->broadcastDashboardStale($project);
        }
        $this->projects->broadcastDashboardStaleForUsers([$user->id]);
    }

    /**
     * Passa a organização para outra pessoa dela. Quem recebe vira dono (e o
     * plano Business da organização passa a ser o dela); quem passou vira admin.
     * Os projetos continuam com quem os criou.
     */
    public function transferOwnership(Organization $org, User $newOwner): void
    {
        DB::transaction(function () use ($org, $newOwner) {
            $oldOwnerId = $org->owner_id;
            $org->memberships()->where('user_id', $oldOwnerId)->update(['role' => Organization::ROLE_ADMIN]);
            $org->memberships()->where('user_id', $newOwner->id)->update(['role' => Organization::ROLE_OWNER]);
            $org->forceFill(['owner_id' => $newOwner->id])->save();
        });

        // Quem passa a "segurar" o plano mudou: os painéis recalculam os limites
        $this->projects->broadcastDashboardStaleForUsers($org->memberships()->pluck('user_id')->all());
    }

    /**
     * Antes de excluir uma conta: o dono não pode levar a organização junto se
     * houver outras pessoas nela. Devolve o motivo, ou null se pode excluir.
     */
    public function accountDeletionBlocker(User $user): ?string
    {
        $org = $user->organization();
        if ($org && $org->owner_id === $user->id && $org->memberships()->count() > 1) {
            return "Você é dono da organização \"{$org->name}\". Antes de excluir a conta, passe a organização "
                . 'para outra pessoa em Organização > Configurações.';
        }

        return null;
    }

    /**
     * Na exclusão da conta: quem é membro sai como numa saída normal (os
     * projetos e as tarefas ficam na organização); o dono sozinho encerra a
     * organização e os projetos voltam a ser só dele.
     */
    public function detachDeletedAccount(User $user): void
    {
        $org = $user->organization();
        if (! $org) {
            return;
        }

        if ($org->owner_id === $user->id) {
            $org->delete();

            return;
        }

        $this->removeMember($org, $user);
        $this->notifications->notify($org->owner_id, 'organization_left', 'Saída da organização',
            ($user->display_name ?: $user->name) . " excluiu a conta e saiu da organização \"{$org->name}\". "
            . 'Os projetos dessa pessoa na organização passaram para você, e as tarefas abertas ficaram sem responsável.');
    }

    /** Põe a pessoa no projeto (ou sobe o papel para líder, se for o caso). */
    private function ensureMember(Project $project, User $user, string $role): void
    {
        $current = $project->members()->where('users.id', $user->id)->first()?->pivot?->role;
        if ($current === null) {
            $project->members()->attach($user->id, ['role' => $role]);
        } elseif ($role === 'leader' && $current !== 'leader') {
            $project->members()->updateExistingPivot($user->id, ['role' => 'leader']);
        }
    }
}
