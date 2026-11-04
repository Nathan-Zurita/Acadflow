<?php

use App\Models\Task;
use App\Models\User;

function proOwner(User $user): void
{
    $user->forceFill(['plan' => 'pro', 'plan_status' => 'active', 'plan_expires_at' => now()->addMonth()])->save();
}

it('no Gratuito o relatório fica travado', function () {
    [$leader, $project] = createLeaderAndProject();

    $this->actingAs($leader)->getJson("/api/projects/{$project->id}")->assertJsonPath('plan_access.report', false);
    $this->actingAs($leader)->postJson("/api/projects/{$project->id}/report")->assertForbidden();
});

it('monta o relatório com a participação, as tarefas e um código', function () {
    [$leader, $project] = createLeaderAndProject();
    proOwner($leader);
    $member = User::factory()->create(['name' => 'Bruno Lima']);
    $project->members()->attach($member->id, ['role' => 'member']);

    $late = Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'title' => 'Fichamento', 'status' => 'done', 'assignee_id' => $member->id, 'due_date' => now()->subDays(5)->toDateString()]);
    $late->forceFill(['updated_at' => now()->subDays(2)])->saveQuietly();
    Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'title' => 'Introdução', 'status' => 'in_progress', 'assignee_id' => $leader->id, 'due_date' => now()->addDays(3)->toDateString()]);

    $res = $this->actingAs($member)->postJson("/api/projects/{$project->id}/report")->assertOk();

    expect($res->json('code'))->toMatch('/^AF-[A-Z0-9]{4}-[A-Z0-9]{4}$/')
        ->and($res->json('totals.done'))->toBe(1)
        ->and($res->json('totals.tasks'))->toBe(2)
        ->and(array_sum(array_column($res->json('members'), 'share')))->toBe(100)
        ->and(collect($res->json('members'))->firstWhere('leader', true)['name'])->toBe($leader->name);

    $tasks = collect($res->json('tasks'))->keyBy('title');
    expect($tasks['Fichamento']['situation'])->toBe('late')
        ->and($tasks['Fichamento']['days'])->toBe(3)
        ->and($tasks['Fichamento']['who'])->toBe(['Bruno'])
        ->and($tasks['Introdução']['situation'])->toBe('open');

    // Nada mudou: o mesmo código; mudou algo: código novo
    $again = $this->actingAs($leader)->postJson("/api/projects/{$project->id}/report")->json('code');
    expect($again)->toBe($res->json('code'));
    Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'status' => 'backlog']);
    expect($this->actingAs($leader)->postJson("/api/projects/{$project->id}/report")->json('code'))->not->toBe($res->json('code'));
});

it('quem é de fora não gera relatório', function () {
    [$leader, $project] = createLeaderAndProject();
    proOwner($leader);

    $this->actingAs(User::factory()->create())->postJson("/api/projects/{$project->id}/report")->assertForbidden();
});

it('o professor confere o código sem entrar, e só vê o essencial', function () {
    [$leader, $project] = createLeaderAndProject();
    proOwner($leader);
    $code = $this->actingAs($leader)->postJson("/api/projects/{$project->id}/report")->json('code');
    auth()->guard('web')->logout();

    $this->getJson('/api/public/reports/'.strtolower($code))
        ->assertOk()
        ->assertJsonPath('project.name', $project->name)
        ->assertJsonMissingPath('tasks')
        ->assertJsonMissingPath('members.0.focus_minutes');
    $this->getJson('/api/public/reports/AF-NADA-AQUI')->assertNotFound();
});

it('baixa o relatório já em PDF, com o mesmo código', function () {
    [$leader, $project] = createLeaderAndProject();
    proOwner($leader);
    Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'title' => 'Introdução', 'status' => 'done', 'assignee_id' => $leader->id]);

    $code = $this->actingAs($leader)->postJson("/api/projects/{$project->id}/report")->json('code');
    $res = $this->actingAs($leader)->get("/api/projects/{$project->id}/report/pdf")->assertOk();

    expect($res->headers->get('Content-Type'))->toBe('application/pdf')
        ->and($res->headers->get('Content-Disposition'))->toContain('attachment; filename="Relatorio de contribuicao - ')
        ->and(substr($res->getContent(), 0, 5))->toBe('%PDF-')
        ->and(\App\Models\ContributionReport::where('project_id', $project->id)->count())->toBe(1);
    expect($code)->not->toBeEmpty();
});

it('no Gratuito o PDF também fica travado', function () {
    [$leader, $project] = createLeaderAndProject();

    $this->actingAs($leader)->get("/api/projects/{$project->id}/report/pdf")->assertForbidden();
});
