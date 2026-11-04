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
