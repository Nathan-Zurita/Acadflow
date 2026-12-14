<?php

use App\Models\Organization;
use App\Models\OrganizationInvitation;
use App\Models\Project;
use App\Models\Task;
use App\Models\User;
use App\Notifications\Organizations\OrganizationInvitationNotification;
use App\Services\AiPlanService;
use Illuminate\Support\Facades\Notification;

/*
 * Organização do Business (estilo Google Workspace, sem nota fiscal): a empresa
 * é dona dos projetos e das pessoas; o plano de quem assina vale para todos.
 */

function businessOwner(): User
{
    $user = User::factory()->create();
    $user->forceFill(['plan' => 'business', 'plan_status' => 'active', 'plan_expires_at' => now()->addMonth()])->save();

    return $user;
}

/** Cria a organização pela API e devolve [dono, organização]. */
function orgWithOwner($test): array
{
    $owner = businessOwner();
    $test->actingAs($owner)->postJson('/api/organization', ['name' => 'Consultoria Alfa'])->assertCreated();

    return [$owner, $owner->fresh()->organization()];
}

/** Convida por e-mail e devolve o token que foi no e-mail. */
function inviteByEmail($test, User $by, string $email, string $role = 'member'): string
{
    Notification::fake();
    $test->actingAs($by)->postJson('/api/organization/invitations', ['emails' => [$email], 'role' => $role])->assertCreated();
    $token = null;
    Notification::assertSentOnDemand(OrganizationInvitationNotification::class, function ($n, $channels, $notifiable) use ($email, &$token) {
        $token = $n->token;

        return $notifiable->routes['mail'] === $email;
    });

    return $token;
}

function joinOrg($test, Organization $org, string $role = 'member'): User
{
    $user = User::factory()->create();
    $org->memberships()->create(['user_id' => $user->id, 'role' => $role]);

    return $user;
}

it('quem assina o Business cria a organização e os projetos pessoais passam para ela', function () {
    $owner = businessOwner();
    $project = Project::factory()->create(['owner_id' => $owner->id]);

    $this->actingAs($owner)->getJson('/api/organization')->assertOk()
        ->assertJsonPath('organization', null)->assertJsonPath('can_create', true)->assertJsonPath('personal_projects', 1);

    $this->actingAs($owner)->postJson('/api/organization', ['name' => 'Consultoria Alfa'])->assertCreated()
        ->assertJsonPath('organization.name', 'Consultoria Alfa')
        ->assertJsonPath('organization.role', 'owner')
        ->assertJsonPath('organization.seats.used', 1)
        ->assertJsonPath('organization.seats.limit', 50);

    expect($project->fresh()->organization_id)->not->toBeNull();
    $this->actingAs($owner)->getJson('/api/auth/me')->assertOk()
        ->assertJsonPath('user.organization.name', 'Consultoria Alfa')
        ->assertJsonPath('user.organization.business', true);

    // Uma organização por pessoa
    $this->actingAs($owner)->postJson('/api/organization', ['name' => 'Outra'])->assertStatus(422);
});

it('sem o Business não dá para criar organização', function () {
    $user = User::factory()->create();

    $this->actingAs($user)->getJson('/api/organization')->assertOk()->assertJsonPath('can_create', false);
    $this->actingAs($user)->postJson('/api/organization', ['name' => 'Empresa'])->assertForbidden();
});

it('convite por e-mail: a pessoa certa aceita e entra com o papel do convite', function () {
    [$owner, $org] = orgWithOwner($this);
    $token = inviteByEmail($this, $owner, 'ana@empresa.test', 'admin');

    // Prévia pública, com o e-mail mascarado
    $this->getJson("/api/org-invite/{$token}")->assertOk()
        ->assertJsonPath('organization.name', 'Consultoria Alfa')
        ->assertJsonPath('kind', 'email')
        ->assertJsonPath('role', 'admin')
        ->assertJsonPath('email_hint', 'an•@empresa.test');

    // Outra conta não aceita
    $intruder = User::factory()->create();
    $this->actingAs($intruder)->postJson("/api/org-invite/{$token}/accept")->assertForbidden()->assertJsonPath('wrong_account', true);

    $ana = User::factory()->create(['email' => 'Ana@Empresa.test']);
    $this->actingAs($ana)->postJson("/api/org-invite/{$token}/accept")->assertOk()->assertJsonPath('role', 'admin');

    expect($org->roleOf($ana))->toBe('admin')
        ->and(OrganizationInvitation::count())->toBe(0);
    // O link do convite não serve mais
    $this->getJson("/api/org-invite/{$token}")->assertNotFound();
});

it('convite pula quem já está na organização e reenvia o que já existia', function () {
    [$owner, $org] = orgWithOwner($this);
    inviteByEmail($this, $owner, 'bia@empresa.test');

    Notification::fake();
    $this->actingAs($owner)->postJson('/api/organization/invitations', ['emails' => [$owner->email, 'bia@empresa.test', 'caio@empresa.test']])
        ->assertCreated()
        ->assertJsonPath('sent', ['caio@empresa.test'])
        ->assertJsonPath('resent', ['bia@empresa.test'])
        ->assertJsonPath('skipped.0.reason', 'Já faz parte da organização.');

    expect(OrganizationInvitation::count())->toBe(2);
});

it('convites respeitam as vagas da organização', function () {
    config(['plans.plans.business.limits.seats' => 3]);
    [$owner, $org] = orgWithOwner($this);
    Notification::fake();

    $this->actingAs($owner)->postJson('/api/organization/invitations', ['emails' => ['a@x.test', 'b@x.test', 'c@x.test']])
        ->assertStatus(422)->assertJsonPath('limit_reached', 'seats');
    $this->actingAs($owner)->postJson('/api/organization/invitations', ['emails' => ['a@x.test', 'b@x.test']])->assertCreated();

    // Tudo reservado: nem por link entra mais ninguém
    $link = $this->actingAs($owner)->postJson('/api/organization/invite-link')->assertOk()->json('invite_link');
    $token = basename($link);
    $this->actingAs(User::factory()->create())->postJson("/api/org-invite/{$token}/accept")
        ->assertStatus(422)->assertJsonPath('limit_reached', 'seats');
});

it('membro comum não convida nem vê o painel de gestão', function () {
    [$owner, $org] = orgWithOwner($this);
    $member = joinOrg($this, $org);

    $this->actingAs($member)->postJson('/api/organization/invitations', ['emails' => ['x@x.test']])->assertForbidden();
    $this->actingAs($member)->getJson('/api/organization/projects')->assertForbidden();
    $this->actingAs($member)->getJson('/api/organization')->assertOk()
        ->assertJsonPath('organization.role', 'member')
        ->assertJsonPath('organization.invite_link', null);
    $this->actingAs($member)->getJson('/api/organization/members')->assertOk()->assertJsonCount(2, 'members');
});

it('link de convite: entra como membro; desligado, deixa de valer', function () {
    [$owner, $org] = orgWithOwner($this);
    $token = basename($this->actingAs($owner)->postJson('/api/organization/invite-link')->json('invite_link'));

    $this->getJson("/api/org-invite/{$token}")->assertOk()->assertJsonPath('kind', 'link');
    $dev = User::factory()->create();
    $this->actingAs($dev)->postJson("/api/org-invite/{$token}/accept")->assertOk()->assertJsonPath('role', 'member');
    // De novo: já faz parte
    $this->actingAs($dev)->postJson("/api/org-invite/{$token}/accept")->assertOk()->assertJsonPath('already_member', true);

    $this->actingAs($owner)->deleteJson('/api/organization/invite-link')->assertOk();
    $this->getJson("/api/org-invite/{$token}")->assertNotFound();
});

it('quem já está em outra organização não entra em uma segunda', function () {
    [$owner, $org] = orgWithOwner($this);
    [$owner2, $org2] = orgWithOwner($this);
    $token = basename($this->actingAs($owner)->postJson('/api/organization/invite-link')->json('invite_link'));

    $this->actingAs($owner2)->postJson("/api/org-invite/{$token}/accept")->assertStatus(422);
});

it('convite vencido não abre', function () {
    [$owner, $org] = orgWithOwner($this);
    $token = inviteByEmail($this, $owner, 'velho@x.test');
    OrganizationInvitation::query()->update(['expires_at' => now()->subMinute()]);

    $this->getJson("/api/org-invite/{$token}")->assertNotFound();
});

it('projeto criado na organização usa o plano dela, não o de quem cria', function () {
    [$owner, $org] = orgWithOwner($this);
    $member = joinOrg($this, $org); // Gratuito
    // Já no limite de projetos pessoais do Gratuito
    Project::factory()->count(5)->create(['owner_id' => $member->id]);

    $this->actingAs($member)->postJson('/api/projects', ['name' => 'Pessoal demais'])->assertForbidden();
    $id = $this->actingAs($member)->postJson('/api/projects', ['name' => 'Plano de expansão', 'organization_id' => $org->id])
        ->assertCreated()
        ->assertJsonPath('owner_business', true)
        ->assertJsonPath('organization.name', 'Consultoria Alfa')
        ->json('id');

    expect(Project::find($id)->planHolder()->id)->toBe($owner->id);

    // Quem não é da organização não cria nela
    $this->actingAs(User::factory()->create())->postJson('/api/projects', ['name' => 'X', 'organization_id' => $org->id])->assertForbidden();
});

it('a IA nos projetos da organização usa a cota compartilhada dela', function () {
    [$owner, $org] = orgWithOwner($this);
    $member = joinOrg($this, $org);
    $project = Project::factory()->create(['owner_id' => $member->id, 'organization_id' => $org->id]);
    $project->members()->attach($member->id, ['role' => 'leader']);

    $this->mock(AiPlanService::class)->shouldReceive('generatePlan')->once()->andReturn([['title' => 'T']]);
    // O Gratuito sozinho não teria IA; na organização tem
    $this->actingAs($member)->postJson("/api/projects/{$project->id}/ai/generate-plan", ['content' => 'Enunciado'])->assertOk();
    expect($org->fresh()->aiUsed())->toBe(1)
        ->and((int) $member->fresh()->ai_usage_count)->toBe(0);

    // Cota da organização esgotada
    $org->forceFill(['ai_usage_period' => now()->format('Y-m'), 'ai_usage_count' => (int) config('plans.plans.business.limits.ai_per_month')])->save();
    $this->actingAs($member)->postJson("/api/projects/{$project->id}/ai/generate-plan", ['content' => 'Enunciado'])
        ->assertForbidden()->assertJsonPath('limit_reached', 'ai_per_month');
});

it('ao remover alguém, os projetos e as tarefas ficam na organização', function () {
    [$owner, $org] = orgWithOwner($this);
    $leaving = joinOrg($this, $org);
    $heir = joinOrg($this, $org);

    $orgProject = Project::factory()->create(['owner_id' => $leaving->id, 'organization_id' => $org->id]);
    $orgProject->members()->attach($leaving->id, ['role' => 'leader']);
    $open = Task::factory()->create(['project_id' => $orgProject->id, 'assignee_id' => $leaving->id, 'status' => 'pending']);
    $open->assignees()->attach($leaving->id);
    $done = Task::factory()->create(['project_id' => $orgProject->id, 'assignee_id' => $leaving->id, 'status' => 'done']);
    $personal = Project::factory()->create(['owner_id' => $leaving->id]);

    $this->actingAs($owner)->deleteJson("/api/organization/members/{$leaving->id}", ['transfer_to' => $heir->id])->assertNoContent();

    $orgProject->refresh();
    expect($org->roleOf($leaving))->toBeNull()
        ->and($orgProject->owner_id)->toBe($heir->id)
        ->and($orgProject->members()->where('users.id', $heir->id)->first()->pivot->role)->toBe('leader')
        ->and($orgProject->members()->where('users.id', $leaving->id)->exists())->toBeFalse()
        ->and($open->fresh()->assignee_id)->toBe($heir->id)
        ->and($open->fresh()->assignees()->pluck('users.id')->all())->toBe([$heir->id])
        ->and($done->fresh()->assignee_id)->toBe($leaving->id)
        ->and($personal->fresh()->owner_id)->toBe($leaving->id)
        ->and($personal->fresh()->organization_id)->toBeNull();
});

it('o dono não sai nem é removido; membro sai e as tarefas ficam sem responsável', function () {
    [$owner, $org] = orgWithOwner($this);
    $admin = joinOrg($this, $org, 'admin');
    $member = joinOrg($this, $org);
    $project = Project::factory()->create(['owner_id' => $owner->id, 'organization_id' => $org->id]);
    $project->members()->attach($member->id, ['role' => 'member']);
    $task = Task::factory()->create(['project_id' => $project->id, 'assignee_id' => $member->id, 'status' => 'in_progress']);

    $this->actingAs($admin)->deleteJson("/api/organization/members/{$owner->id}")->assertStatus(422);
    $this->actingAs($owner)->postJson('/api/organization/leave')->assertStatus(422);
    $this->actingAs($admin)->patchJson("/api/organization/members/{$owner->id}", ['role' => 'member'])->assertStatus(422);

    $this->actingAs($member)->postJson('/api/organization/leave')->assertNoContent();
    expect($task->fresh()->assignee_id)->toBeNull()
        ->and($project->members()->where('users.id', $member->id)->exists())->toBeFalse();

    // Transferir para quem não é da organização não vale
    $outsider = User::factory()->create();
    $this->actingAs($owner)->deleteJson("/api/organization/members/{$admin->id}", ['transfer_to' => $outsider->id])->assertStatus(422);
});

it('dono e admins veem todos os projetos da organização e podem entrar neles', function () {
    [$owner, $org] = orgWithOwner($this);
    $admin = joinOrg($this, $org, 'admin');
    $member = joinOrg($this, $org);
    $project = Project::factory()->create(['owner_id' => $member->id, 'organization_id' => $org->id]);
    $project->members()->attach($member->id, ['role' => 'leader']);

    $this->actingAs($admin)->getJson('/api/organization/projects')->assertOk()
        ->assertJsonPath('projects.0.name', $project->name)
        ->assertJsonPath('projects.0.is_member', false);
    $this->actingAs($admin)->getJson("/api/projects/{$project->id}")->assertForbidden();

    $this->actingAs($admin)->postJson("/api/organization/projects/{$project->id}/join")->assertOk();
    $this->actingAs($admin)->getJson("/api/projects/{$project->id}")->assertOk();
});

it('pagamentos sem assinatura no Asaas voltam vazios', function () {
    [$owner, $org] = orgWithOwner($this);

    $this->actingAs($owner)->getJson('/api/organization/payments')->assertOk()
        ->assertJsonPath('payments', [])->assertJsonPath('available', true);
});

it('com o Business vencido, convites, reenvios e entradas ficam pausados', function () {
    [$owner, $org] = orgWithOwner($this);
    $token = inviteByEmail($this, $owner, 'pausa@empresa.test');
    $invitation = $org->invitations()->first();
    $link = $this->actingAs($owner)->postJson('/api/organization/invite-link')->json('invite_link');

    $owner->forceFill(['plan_expires_at' => now()->subDay()])->save();

    $this->actingAs($owner)->getJson('/api/organization')
        ->assertOk()->assertJsonPath('organization.business', false);
    $this->actingAs($owner)->postJson('/api/organization/invitations', ['emails' => ['outra@empresa.test']])->assertForbidden();
    $this->actingAs($owner)->postJson("/api/organization/invitations/{$invitation->id}/resend")->assertForbidden();

    $guest = User::factory()->create(['email' => 'pausa@empresa.test']);
    $this->actingAs($guest)->postJson("/api/org-invite/{$token}/accept")->assertStatus(422);
    $byLink = User::factory()->create();
    $this->actingAs($byLink)->postJson('/api/org-invite/' . basename($link) . '/accept')->assertStatus(422);

    expect($org->memberships()->count())->toBe(1);
});

it('o dono passa a organização para outra pessoa e vira admin', function () {
    [$owner, $org] = orgWithOwner($this);
    $member = joinOrg($this, $org);
    $outsider = User::factory()->create();

    // Só o dono passa; e só para quem já está na organização
    $this->actingAs($member)->postJson('/api/organization/transfer', ['user_id' => $member->id])->assertForbidden();
    $this->actingAs($owner)->postJson('/api/organization/transfer', ['user_id' => $outsider->id])->assertStatus(422);
    $this->actingAs($owner)->postJson('/api/organization/transfer', ['user_id' => $owner->id])->assertStatus(422);

    // Quem recebe não tem Business: a organização fica inativa até assinar
    $this->actingAs($owner)->postJson('/api/organization/transfer', ['user_id' => $member->id])
        ->assertOk()->assertJsonPath('owner_id', $member->id)->assertJsonPath('business', false);

    $org->refresh();
    expect($org->owner_id)->toBe($member->id)
        ->and($org->roleOf($member))->toBe('owner')
        ->and($org->roleOf($owner))->toBe('admin');
    $this->assertDatabaseHas('notifications', ['user_id' => $member->id, 'type' => 'organization_owner']);

    // Quem passou agora pode sair normalmente
    $this->actingAs($owner)->postJson('/api/organization/leave')->assertNoContent();
});

it('o dono com outras pessoas não exclui a conta sem passar a organização', function () {
    [$owner, $org] = orgWithOwner($this);
    $owner->forceFill(['password' => 'Bye#Pass123'])->save();
    joinOrg($this, $org);

    $this->actingAs($owner)->deleteJson('/api/auth/account', ['current_password' => 'Bye#Pass123'])
        ->assertStatus(422)->assertJsonFragment(['message' => "Você é dono da organização \"Consultoria Alfa\". Antes de excluir a conta, passe a organização para outra pessoa em Organização > Configurações."]);

    expect($owner->fresh()->trashed())->toBeFalse();
});

it('quem é membro e exclui a conta sai da organização e o trabalho fica', function () {
    Notification::fake();
    [$owner, $org] = orgWithOwner($this);
    $member = joinOrg($this, $org);
    $member->forceFill(['password' => 'Bye#Pass123'])->save();
    $project = Project::factory()->create(['owner_id' => $member->id, 'organization_id' => $org->id]);
    $project->members()->attach($member->id, ['role' => 'leader']);

    $this->actingAs($member)->deleteJson('/api/auth/account', ['current_password' => 'Bye#Pass123'])->assertOk();

    expect($org->roleOf($member))->toBeNull()
        ->and($project->fresh()->owner_id)->toBe($owner->id)
        ->and($project->fresh()->organization_id)->toBe($org->id);
    $this->assertDatabaseHas('notifications', ['user_id' => $owner->id, 'type' => 'organization_left']);
});

it('o dono sozinho exclui a conta e a organização acaba', function () {
    Notification::fake();
    [$owner, $org] = orgWithOwner($this);
    $owner->forceFill(['password' => 'Bye#Pass123'])->save();
    $project = Project::factory()->create(['owner_id' => $owner->id, 'organization_id' => $org->id]);

    $this->actingAs($owner)->deleteJson('/api/auth/account', ['current_password' => 'Bye#Pass123'])->assertOk();

    expect(Organization::find($org->id))->toBeNull()
        ->and($project->fresh()->organization_id)->toBeNull();
});
