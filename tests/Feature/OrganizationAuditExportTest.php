<?php

use App\Models\Organization;
use App\Models\OrganizationAuditLog;
use App\Models\Project;
use App\Models\Task;
use App\Models\User;

/*
 * Business: registro de atividade da organização e exportação em planilha.
 */

function auditOrgOwner($test): array
{
    $owner = User::factory()->create(['name' => 'Rita Dona']);
    $owner->forceFill(['plan' => 'business', 'plan_status' => 'active', 'plan_expires_at' => now()->addMonth()])->save();
    $test->actingAs($owner)->postJson('/api/organization', ['name' => 'Consultoria Alfa'])->assertCreated();

    return [$owner, $owner->fresh()->organization()];
}

function auditJoinByLink($test, User $owner, string $name): User
{
    $link = $test->actingAs($owner)->postJson('/api/organization/invite-link')->assertOk()->json('invite_link');
    $user = User::factory()->create(['name' => $name]);
    $test->actingAs($user)->postJson('/api/org-invite/' . basename($link) . '/accept')->assertOk();

    return $user;
}

it('registra o que acontece na organização e mostra para dono e admins', function () {
    [$owner, $org] = auditOrgOwner($this);
    $bia = auditJoinByLink($this, $owner, 'Bia Souza');

    $this->actingAs($owner)->patchJson("/api/organization/members/{$bia->id}", ['role' => 'admin'])->assertOk();
    $this->actingAs($owner)->patchJson('/api/organization', ['name' => 'Consultoria Beta'])->assertOk();

    $projectId = $this->actingAs($owner)->postJson('/api/projects', ['name' => 'Site novo', 'organization_id' => $org->id])
        ->assertCreated()->json('id');
    $this->actingAs($owner)->deleteJson("/api/projects/{$projectId}")->assertNoContent();

    $texts = collect($this->actingAs($bia)->getJson('/api/organization/audit')->assertOk()->json('entries'))
        ->map(fn ($e) => "{$e['actor']['name']} {$e['text']}")->all();

    expect($texts)->toBe([
        'Rita Dona apagou o projeto "Site novo"',
        'Rita Dona criou o projeto "Site novo"',
        'Rita Dona mudou o nome da organização de "Consultoria Alfa" para "Consultoria Beta"',
        'Rita Dona mudou o papel de Bia Souza para Administrador',
        'Bia Souza entrou pelo link de convite',
        'Rita Dona criou um novo link de convite',
        'Rita Dona criou a organização "Consultoria Alfa"',
    ]);
});

it('membro comum não vê o registro nem exporta', function () {
    [$owner] = auditOrgOwner($this);
    $caio = auditJoinByLink($this, $owner, 'Caio Lima');

    $this->actingAs($caio)->getJson('/api/organization/audit')->assertForbidden();
    $this->actingAs($caio)->get('/api/organization/export/pessoas')->assertForbidden();
});

it('registra saída, remoção e convites por e-mail', function () {
    [$owner, $org] = auditOrgOwner($this);
    $dani = auditJoinByLink($this, $owner, 'Dani Reis');
    $edu = auditJoinByLink($this, $owner, 'Edu Prado');

    \Illuminate\Support\Facades\Notification::fake();
    $this->actingAs($owner)->postJson('/api/organization/invitations', ['emails' => ['nova@empresa.test'], 'role' => 'member'])->assertCreated();
    $this->actingAs($dani)->postJson('/api/organization/leave')->assertNoContent();
    $this->actingAs($owner)->deleteJson("/api/organization/members/{$edu->id}", ['transfer_to' => $owner->id])->assertNoContent();

    $texts = $org->auditLogs()->orderByDesc('id')->limit(3)->get()->map(fn ($e) => "{$e->actorLabel()} {$e->describe()}")->all();

    expect($texts)->toBe([
        'Rita Dona removeu Edu Prado da organização e passou as tarefas abertas para Rita Dona',
        'Dani Reis saiu da organização',
        'Rita Dona convidou nova@empresa.test',
    ]);
});

it('exporta as tarefas em CSV para o Excel e registra a exportação', function () {
    [$owner, $org] = auditOrgOwner($this);
    $project = Project::factory()->create(['owner_id' => $owner->id, 'organization_id' => $org->id, 'name' => 'Implantação']);
    $project->members()->attach($owner->id, ['role' => 'leader']);
    $task = Task::factory()->create([
        'project_id' => $project->id, 'created_by' => $owner->id, 'assignee_id' => $owner->id,
        'title' => '=HYPERLINK("http://x")', 'status' => 'in_progress', 'priority' => 'high', 'due_date' => '2026-12-20',
    ]);

    $response = $this->actingAs($owner)->get('/api/organization/export/tarefas')->assertOk();
    expect($response->headers->get('Content-Type'))->toContain('text/csv')
        ->and($response->headers->get('Content-Disposition'))->toContain('consultoria-alfa-tarefas-');

    $csv = $response->streamedContent();
    $lines = explode("\r\n", trim($csv));

    expect(str_starts_with($csv, "\xEF\xBB\xBF"))->toBeTrue()
        ->and($lines[0])->toBe("\xEF\xBB\xBFProjeto;Tarefa;Status;Prioridade;Responsáveis;Prazo;\"Concluída em\";\"Criada em\";\"Criada por\"")
        // Fórmula neutralizada, status com o nome da coluna, prazo sem mudar de dia
        ->and($lines[1])->toStartWith("Implantação;\"'=HYPERLINK(\"\"http://x\"\")\";\"Em andamento\";Alta;\"Rita Dona\";20/12/2026;");

    expect(OrganizationAuditLog::where('organization_id', $org->id)->where('action', 'data.exported')->value('meta'))
        ->toBe(['type' => 'tarefas']);
});

it('exporta pessoas, projetos e atividade e recusa tipo desconhecido', function () {
    [$owner, $org] = auditOrgOwner($this);
    auditJoinByLink($this, $owner, 'Fabi Nunes');

    $people = $this->actingAs($owner)->get('/api/organization/export/pessoas')->assertOk()->streamedContent();
    expect($people)->toContain('"Rita Dona";')->toContain(';Dono;')->toContain('"Fabi Nunes";')->toContain(';Membro;');

    $this->actingAs($owner)->get('/api/organization/export/projetos')->assertOk();

    $activity = $this->actingAs($owner)->get('/api/organization/export/atividade')->assertOk()->streamedContent();
    expect($activity)->toContain('"Fabi Nunes";"entrou pelo link de convite"');

    $this->actingAs($owner)->get('/api/organization/export/senhas')->assertNotFound();
});
