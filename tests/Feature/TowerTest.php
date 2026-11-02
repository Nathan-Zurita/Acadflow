<?php

use App\Models\Task;
use App\Models\User;
use Illuminate\Support\Carbon;

afterEach(fn () => Carbon::setTestNow());

it('empilha as tarefas concluídas do semestre, da mais antiga para a mais nova', function () {
    Carbon::setTestNow('2026-11-20 15:00:00');
    [$me, $project] = createLeaderAndProject();
    $colega = User::factory()->create();
    $project->members()->attach($colega->id, ['role' => 'member']);

    $old = Task::factory()->create(['project_id' => $project->id, 'created_by' => $me->id, 'assignee_id' => $me->id, 'status' => 'done', 'title' => 'Primeira']);
    $old->forceFill(['updated_at' => '2026-08-01 10:00'])->saveQuietly();
    $new = Task::factory()->create(['project_id' => $project->id, 'created_by' => $me->id, 'assignee_id' => $colega->id, 'status' => 'done', 'title' => 'Da colega']);
    $new->forceFill(['updated_at' => '2026-11-10 10:00'])->saveQuietly();
    // Fora: semestre passado e tarefa ainda aberta
    $past = Task::factory()->create(['project_id' => $project->id, 'created_by' => $me->id, 'assignee_id' => $me->id, 'status' => 'done']);
    $past->forceFill(['updated_at' => '2026-03-01 10:00'])->saveQuietly();
    Task::factory()->create(['project_id' => $project->id, 'created_by' => $me->id, 'status' => 'pending']);

    $res = $this->actingAs($me)->getJson('/api/tower')->assertOk()->json();

    expect($res['period'])->toBe('2º semestre de 2026')
        ->and(array_column($res['blocks'], 'title'))->toBe(['Primeira', 'Da colega'])
        ->and($res['blocks'][0]['mine'])->toBeTrue()
        ->and($res['blocks'][1]['mine'])->toBeFalse()
        ->and($res['mine'])->toBe(1);
});

it('não mostra tarefas de projetos dos outros', function () {
    [, $project] = createLeaderAndProject();
    Task::factory()->create(['project_id' => $project->id, 'status' => 'done']);
    $stranger = User::factory()->create();

    $this->actingAs($stranger)->getJson('/api/tower')->assertOk()->assertJsonCount(0, 'blocks');
});
