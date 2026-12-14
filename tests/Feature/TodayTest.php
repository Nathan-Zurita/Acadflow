<?php

use App\Models\Meeting;
use App\Models\Task;
use App\Models\User;

it('mostra entregas chegando, aprovações do líder e próximas reuniões', function () {
    [$leader, $project] = createLeaderAndProject();
    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);
    $project->update(['deadline' => now()->toDateString(), 'status' => 'active']);

    Task::factory()->create(['project_id' => $project->id, 'created_by' => $member->id, 'assignee_id' => $member->id, 'status' => 'review', 'approval_status' => null, 'title' => 'Introdução']);
    Task::factory()->create(['project_id' => $project->id, 'created_by' => $member->id, 'status' => 'backlog', 'approval_status' => null]);
    Meeting::create(['project_id' => $project->id, 'created_by' => $leader->id, 'title' => 'Alinhamento', 'scheduled_at' => now()->addDay()]);

    $res = $this->actingAs($leader)->getJson('/api/today')->assertOk();
    expect($res->json('deliveries.0.id'))->toBe($project->id)
        ->and($res->json('deliveries.0.open_tasks'))->toBe(2)
        ->and($res->json('approvals.0.title'))->toBe('Introdução')
        ->and($res->json('meetings.0.title'))->toBe('Alinhamento');

    // Membro comum não vê a fila de aprovação
    $this->actingAs($member)->getJson('/api/today')->assertOk()->assertJsonCount(0, 'approvals');
});

it('não mostra projetos de quem não é do grupo', function () {
    [$leader, $project] = createLeaderAndProject();
    $project->update(['deadline' => now()->toDateString()]);

    $this->actingAs(User::factory()->create())->getJson('/api/today')->assertOk()->assertJsonCount(0, 'deliveries');
});

it('mostra o ritmo do grupo e quem está em cada entrega', function () {
    [$leader, $project] = createLeaderAndProject();
    $project->forceFill(['created_at' => now()->subDays(13), 'deadline' => now()->addDays(7)->toDateString(), 'status' => 'active'])->save();

    Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'status' => 'done']);
    Task::factory()->count(3)->create(['project_id' => $project->id, 'created_by' => $leader->id, 'status' => 'backlog']);

    $d = $this->actingAs($leader)->getJson('/api/today')->assertOk()->json('deliveries.0');

    // 13 de 20 dias já passaram (65%) e só 25% do trabalho foi feito: 8 dias atrás do ritmo
    expect($d['pace']['diff_days'])->toBe(-8)
        ->and($d['pace']['days_left'])->toBe(7)
        ->and($d['total_tasks'])->toBe(4)
        ->and($d['done_tasks'])->toBe(1)
        ->and($d['members'])->toHaveCount(1)
        ->and($d['members'][0]['id'])->toBe($leader->id);
});

it('só traz a carteira de projetos quando pedida, com atrasos, ritmo e papel', function () {
    [$leader, $project] = createLeaderAndProject();
    $project->forceFill(['created_at' => now()->subDays(10), 'deadline' => now()->addDays(30)->toDateString(), 'status' => 'active'])->save();
    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);

    Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'status' => 'backlog', 'due_date' => now()->subDays(2)->toDateString()]);
    Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id, 'status' => 'done']);

    // Sem pedir: resposta leve, como o celular usa
    expect($this->actingAs($leader)->getJson('/api/today')->assertOk()->json())->not->toHaveKey('projects');

    $p = $this->actingAs($leader)->getJson('/api/today?projects=1')->assertOk()->json('projects.0');
    expect($p['id'])->toBe($project->id)
        ->and($p['late_tasks'])->toBe(1)
        ->and($p['open_tasks'])->toBe(1)
        ->and($p['status'])->toBe('active')
        ->and($p['is_leader'])->toBeTrue()
        ->and($p['pace'])->not->toBeNull();

    // Membro comum vê o projeto, mas não como líder
    $m = $this->actingAs($member)->getJson('/api/today?projects=1')->assertOk()->json('projects.0');
    expect($m['id'])->toBe($project->id)->and($m['is_leader'])->toBeFalse();

    // Quem não é do grupo não vê
    $this->actingAs(User::factory()->create())->getJson('/api/today?projects=1')->assertOk()->assertJsonCount(0, 'projects');
});
