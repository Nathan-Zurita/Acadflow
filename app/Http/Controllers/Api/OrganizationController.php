<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Attachment;
use App\Models\Organization;
use App\Models\OrganizationAuditLog;
use App\Models\Project;
use App\Models\Task;
use App\Models\User;
use App\Services\AsaasService;
use App\Services\NotificationService;
use App\Services\OrganizationService;
use App\Services\ProjectService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

/**
 * Organização do plano Business: painel da empresa (pessoas, projetos,
 * link de convite e pagamentos). Os convites por e-mail ficam em
 * OrganizationInvitationController.
 *
 * Papéis: o dono (quem assina e responde pela cobrança) e os admins gerenciam;
 * os membros veem a organização e as pessoas.
 */
class OrganizationController extends Controller
{
    public function __construct(
        private OrganizationService $organizations,
        private ProjectService $projects,
        private NotificationService $notifications,
    ) {}

    /** GET /organization — a organização da pessoa (ou se ela pode criar uma). */
    public function show(Request $request): JsonResponse
    {
        $user = $request->user();
        $org = $user->organization();

        if (! $org) {
            return response()->json([
                'organization' => null,
                'can_create' => $user->isBusiness(),
                'personal_projects' => $user->ownedProjects()->whereNull('organization_id')->count(),
            ]);
        }

        return response()->json(['organization' => $this->payload($org, $user), 'can_create' => false]);
    }

    /** POST /organization — cria a organização (só quem assina o Business). */
    public function store(Request $request): JsonResponse
    {
        $user = $request->user();
        $data = $request->validate(['name' => ['required', 'string', 'min:2', 'max:120']]);

        if (! $user->isBusiness()) {
            return response()->json(['message' => 'A organização faz parte do plano Business.', 'limit_reached' => 'organization'], 403);
        }
        if ($user->organization()) {
            return response()->json(['message' => 'Você já faz parte de uma organização.'], 422);
        }

        $org = $this->organizations->create($user, trim($data['name']));
        $org->audit($user, 'organization.created', ['name' => $org->name]);
        $this->projects->broadcastDashboardStaleForUsers([$user->id]);

        return response()->json(['organization' => $this->payload($org->fresh(), $user)], 201);
    }

    /** PATCH /organization — muda o nome. */
    public function update(Request $request): JsonResponse
    {
        $org = $this->managedOrganization($request);
        $data = $request->validate(['name' => ['required', 'string', 'min:2', 'max:120']]);
        $from = $org->name;
        $org->update(['name' => trim($data['name'])]);
        if ($from !== $org->name) {
            $org->audit($request->user(), 'organization.renamed', ['from' => $from, 'to' => $org->name]);
        }

        return response()->json(['organization' => $this->payload($org, $request->user())]);
    }

    /** GET /organization/members — pessoas da organização. */
    public function members(Request $request): JsonResponse
    {
        $org = $this->currentOrganization($request);
        $projectIds = $org->projects()->pluck('id');

        // Projetos e tarefas abertas de cada pessoa, em poucas consultas
        $projectsBy = DB::table('project_members')->whereIn('project_id', $projectIds)
            ->select('user_id', DB::raw('COUNT(*) as c'))->groupBy('user_id')->pluck('c', 'user_id');
        $open = Task::whereIn('project_id', $projectIds)->where('status', '!=', 'done')->get(['id', 'assignee_id']);
        $tasksBy = [];
        foreach ($open as $t) {
            if ($t->assignee_id) $tasksBy[$t->assignee_id][$t->id] = true;
        }
        foreach (DB::table('task_assignees')->whereIn('task_id', $open->pluck('id'))->get(['task_id', 'user_id']) as $row) {
            $tasksBy[$row->user_id][$row->task_id] = true;
        }

        $order = [Organization::ROLE_OWNER => 0, Organization::ROLE_ADMIN => 1, Organization::ROLE_MEMBER => 2];
        $members = $org->members()->get()->map(fn (User $u) => [
            'id' => $u->id,
            'name' => $u->display_name ?: $u->name,
            'email' => $u->email,
            'avatar' => $u->avatar,
            'role' => $u->pivot->role,
            'joined_at' => $u->pivot->created_at?->toIso8601String(),
            'last_login_at' => $u->last_login_at?->toIso8601String(),
            'projects_count' => (int) ($projectsBy[$u->id] ?? 0),
            'open_tasks' => count($tasksBy[$u->id] ?? []),
        ])->sortBy(fn ($m) => sprintf('%d %s', $order[$m['role']] ?? 3, mb_strtolower($m['name'])))->values();

        return response()->json(['members' => $members]);
    }

    /** PATCH /organization/members/{user} — admin ou membro (o dono não muda). */
    public function updateMember(Request $request, User $member): JsonResponse
    {
        $org = $this->managedOrganization($request);
        $data = $request->validate(['role' => ['required', Rule::in([Organization::ROLE_ADMIN, Organization::ROLE_MEMBER])]]);

        $role = $org->roleOf($member);
        if ($role === null) {
            return response()->json(['message' => 'Esta pessoa não faz parte da organização.'], 404);
        }
        if ($role === Organization::ROLE_OWNER) {
            return response()->json(['message' => 'O papel do dono da organização não muda.'], 422);
        }

        $org->memberships()->where('user_id', $member->id)->update(['role' => $data['role']]);
        if ($role !== $data['role']) {
            $org->audit($request->user(), 'member.role_changed', ['member' => $this->nameOf($member), 'role' => $data['role']]);
        }

        return response()->json(['role' => $data['role']]);
    }

    /** DELETE /organization/members/{user} — tira a pessoa (projetos e tarefas ficam). */
    public function removeMember(Request $request, User $member): JsonResponse
    {
        $org = $this->managedOrganization($request);
        $user = $request->user();

        $role = $org->roleOf($member);
        if ($role === null) {
            return response()->json(['message' => 'Esta pessoa não faz parte da organização.'], 404);
        }
        if ($role === Organization::ROLE_OWNER) {
            return response()->json(['message' => 'O dono da organização não pode ser removido.'], 422);
        }
        if ($member->id === $user->id) {
            return response()->json(['message' => 'Para sair, use "Sair da organização".'], 422);
        }

        $transferTo = $this->transferTarget($request, $org, $member);
        if ($transferTo === false) {
            return response()->json(['message' => 'Escolha alguém da organização para receber as tarefas.'], 422);
        }

        $this->organizations->removeMember($org, $member, $transferTo);
        $org->audit($user, 'member.removed', array_filter([
            'member' => $this->nameOf($member),
            'transfer_to' => $transferTo ? $this->nameOf($transferTo) : null,
        ]));
        $this->notifications->notify($member, 'organization_removed', 'Acesso à organização encerrado',
            "Você não faz mais parte da organização \"{$org->name}\". Seus projetos pessoais continuam com você.");

        return response()->json(null, 204);
    }

    /**
     * POST /organization/transfer — o dono passa a organização para outra pessoa
     * dela. O plano Business da organização passa a ser o de quem recebe.
     */
    public function transfer(Request $request): JsonResponse
    {
        $org = $this->currentOrganization($request);
        $user = $request->user();
        abort_unless($org->owner_id === $user->id, 403, 'Só o dono pode passar a organização para outra pessoa.');

        $data = $request->validate(['user_id' => ['required', 'integer']]);
        $to = User::find($data['user_id']);
        if (! $to || $to->id === $user->id || $org->roleOf($to) === null) {
            return response()->json(['message' => 'Escolha alguém que já faz parte da organização.'], 422);
        }

        $this->organizations->transferOwnership($org, $to);
        $org->audit($user, 'ownership.transferred', ['to' => $this->nameOf($to)]);

        $from = $user->display_name ?: $user->name;
        $this->notifications->notify($to, 'organization_owner', 'A organização agora é sua',
            "{$from} passou a organização \"{$org->name}\" para você. O plano Business da organização agora depende da sua assinatura.",
            ['url' => '/organizacao']);

        return response()->json(['owner_id' => $to->id, 'business' => $org->fresh()->isBusiness()]);
    }

    /** POST /organization/leave — a própria pessoa sai (o dono não pode sair). */
    public function leave(Request $request): JsonResponse
    {
        $org = $this->currentOrganization($request);
        $user = $request->user();

        if ($org->owner_id === $user->id) {
            return response()->json(['message' => 'O dono da organização não pode sair dela.'], 422);
        }

        $this->organizations->removeMember($org, $user);
        $org->audit($user, 'member.left');
        $this->notifications->notify($org->owner_id, 'organization_left', 'Saída da organização',
            ($user->display_name ?: $user->name) . " saiu da organização \"{$org->name}\". As tarefas abertas que estavam com essa pessoa ficaram sem responsável.");

        return response()->json(null, 204);
    }

    /** POST /organization/invite-link — cria (ou troca) o link de convite. */
    public function createInviteLink(Request $request): JsonResponse
    {
        $org = $this->managedOrganization($request);
        $org->forceFill(['invite_token' => Str::random(40)])->save();
        $org->audit($request->user(), 'invite_link.created');

        return response()->json(['invite_link' => $this->inviteLink($org)]);
    }

    /** DELETE /organization/invite-link — desliga o link. */
    public function deleteInviteLink(Request $request): JsonResponse
    {
        $org = $this->managedOrganization($request);
        if ($org->invite_token) {
            $org->audit($request->user(), 'invite_link.disabled');
        }
        $org->forceFill(['invite_token' => null])->save();

        return response()->json(['invite_link' => null]);
    }

    /** GET /organization/projects — todos os projetos da organização (dono e admins). */
    public function projects(Request $request): JsonResponse
    {
        $org = $this->managedOrganization($request);
        $userId = $request->user()->id;
        $mine = DB::table('project_members')->where('user_id', $userId)
            ->whereIn('project_id', $org->projects()->select('id'))->pluck('project_id')->flip();

        $list = $org->projects()->with('owner:id,name,display_name')
            ->withCount([
                'members',
                'tasks as open_tasks' => fn ($q) => $q->where('status', '!=', 'done'),
                'tasks as late_tasks' => fn ($q) => $q->where('status', '!=', 'done')->whereNotNull('due_date')->where('due_date', '<', today()),
            ])
            ->orderBy('name')
            ->get()
            ->map(fn (Project $p) => [
                'id' => $p->id,
                'name' => $p->name,
                'status' => $p->status,
                'progress' => $p->progress,
                'deadline' => $p->deadline?->toDateString(),
                'owner' => $p->owner ? ['id' => $p->owner->id, 'name' => $p->owner->display_name ?: $p->owner->name] : null,
                'members_count' => $p->members_count,
                'open_tasks' => $p->open_tasks,
                'late_tasks' => $p->late_tasks,
                'is_member' => $p->owner_id === $userId || isset($mine[$p->id]),
            ]);

        return response()->json(['projects' => $list]);
    }

    /** POST /organization/projects/{project}/join — dono/admin entra no projeto como líder. */
    public function joinProject(Request $request, Project $project): JsonResponse
    {
        $org = $this->managedOrganization($request);
        abort_unless($project->organization_id === $org->id, 404);
        $user = $request->user();

        $isMember = $project->members()->where('users.id', $user->id)->exists();
        if (! $isMember) {
            if ($project->memberLimitReached()) {
                return response()->json(['message' => Project::MEMBER_LIMIT_MESSAGE, 'limit_reached' => 'members'], 403);
            }
            $project->members()->attach($user->id, ['role' => 'leader']);
            $org->audit($user, 'project.joined', ['project' => $project->name]);
            $this->projects->broadcastMembersChanged($project);
            $this->projects->broadcastDashboardStaleForUsers([$user->id]);
        }

        return response()->json(['project_id' => $project->id]);
    }

    /**
     * GET /organization/payments — pagamentos da assinatura (dono e admins).
     * Comprovantes do Asaas; não é nota fiscal.
     */
    public function payments(Request $request, AsaasService $asaas): JsonResponse
    {
        $org = $this->managedOrganization($request);
        $subscriptionId = $org->owner?->asaas_subscription_id;

        if (! $subscriptionId) {
            return response()->json(['payments' => [], 'available' => true]);
        }

        try {
            $raw = Cache::remember("org:{$org->id}:payments:{$subscriptionId}", now()->addMinutes(10),
                fn () => $asaas->subscriptionPayments($subscriptionId));
        } catch (\Throwable $e) {
            Log::warning('Pagamentos da organização indisponíveis: ' . $e->getMessage(), ['organization' => $org->id]);

            return response()->json(['payments' => [], 'available' => false]);
        }

        $payments = collect($raw)->map(fn (array $p) => [
            'id' => $p['id'] ?? null,
            'value' => (float) ($p['value'] ?? 0),
            'status' => $p['status'] ?? null,
            'due_date' => $p['dueDate'] ?? null,
            'paid_at' => $p['clientPaymentDate'] ?? $p['paymentDate'] ?? null,
            'method' => $p['billingType'] ?? null,
            'receipt_url' => $p['transactionReceiptUrl'] ?? null,
            'invoice_url' => $p['invoiceUrl'] ?? null,
        ])->values();

        return response()->json(['payments' => $payments, 'available' => true]);
    }

    /** GET /organization/audit — registro de atividade (dono e admins), do mais recente. */
    public function audit(Request $request): JsonResponse
    {
        $org = $this->managedOrganization($request);
        $page = $org->auditLogs()->with('user')->orderByDesc('id')->simplePaginate(40);

        return response()->json([
            'entries' => collect($page->items())->map(fn (OrganizationAuditLog $e) => [
                'id' => $e->id,
                'action' => $e->action,
                'actor' => ['id' => $e->user_id, 'name' => $e->actorLabel(), 'avatar' => $e->user?->avatar],
                'text' => $e->describe(),
                'created_at' => $e->created_at?->toIso8601String(),
            ])->values(),
            'has_more' => $page->hasMorePages(),
        ]);
    }

    /* ── Apoio ───────────────────────────────────────────────── */

    private function nameOf(User $user): string
    {
        return $user->display_name ?: $user->name;
    }

    private function currentOrganization(Request $request): Organization
    {
        $org = $request->user()->organization();
        abort_unless($org, 404, 'Você não faz parte de uma organização.');

        return $org;
    }

    private function managedOrganization(Request $request): Organization
    {
        $org = $this->currentOrganization($request);
        abort_unless($org->isManager($request->user()), 403, 'Só o dono e os administradores da organização podem fazer isso.');

        return $org;
    }

    /** Para quem vão as tarefas: null = ninguém; false = escolha inválida. */
    private function transferTarget(Request $request, Organization $org, User $leaving): User|false|null
    {
        $id = $request->input('transfer_to');
        if ($id === null || $id === '') {
            return null;
        }
        $target = User::find((int) $id);
        if (! $target || $target->id === $leaving->id || $org->roleOf($target) === null) {
            return false;
        }

        return $target;
    }

    private function inviteLink(Organization $org): ?string
    {
        return $org->invite_token ? rtrim(config('app.url'), '/') . '/convite/organizacao/' . $org->invite_token : null;
    }

    /** @return array<string, mixed> */
    private function payload(Organization $org, User $user): array
    {
        $org->loadMissing('owner');
        $role = $org->roleOf($user);
        $manager = in_array($role, [Organization::ROLE_OWNER, Organization::ROLE_ADMIN], true);
        $owner = $org->owner;

        return [
            'id' => $org->id,
            'name' => $org->name,
            'role' => $role,
            'business' => $org->isBusiness(),
            'owner' => $owner ? ['id' => $owner->id, 'name' => $owner->display_name ?: $owner->name, 'email' => $manager ? $owner->email : null] : null,
            'seats' => [
                'used' => $org->memberships()->count(),
                'pending' => $org->invitations()->where('expires_at', '>', now())->count(),
                'limit' => $org->seatLimit(),
            ],
            'ai' => ['used' => $org->aiUsed(), 'limit' => $owner?->limitFor('ai_per_month')],
            'storage' => [
                'used_bytes' => (int) Attachment::whereIn('project_id', $org->projects()->select('id'))->sum('size'),
                'limit_mb' => $owner?->limitFor('storage_mb'),
            ],
            'projects_count' => $org->projects()->count(),
            'invite_link' => $manager ? $this->inviteLink($org) : null,
            'plan_status' => $manager ? $owner?->plan_status : null,
            'plan_expires_at' => $manager ? $owner?->plan_expires_at?->toIso8601String() : null,
            'created_at' => $org->created_at?->toIso8601String(),
        ];
    }
}
