<?php

use App\Models\Task;

// Recursos aninhados precisam pertencer ao projeto da URL: um usuário não pode
// usar o próprio projeto como "porta" para ler/alterar dados de outro projeto.

test('cannot read a task of another project through own project', function () {
    [$victim, $victimProject] = createLeaderAndProject();
    [$attacker, $attackerProject] = createLeaderAndProject();
    $task = Task::factory()->create(['project_id' => $victimProject->id, 'created_by' => $victim->id]);

    $this->actingAs($attacker)
        ->getJson("/api/projects/{$attackerProject->id}/tasks/{$task->id}")
        ->assertNotFound();
});

test('cannot update or delete a task of another project through own project', function () {
    [$victim, $victimProject] = createLeaderAndProject();
    [$attacker, $attackerProject] = createLeaderAndProject();
    $task = Task::factory()->create(['project_id' => $victimProject->id, 'created_by' => $victim->id, 'title' => 'Original']);

    $this->actingAs($attacker)
        ->putJson("/api/projects/{$attackerProject->id}/tasks/{$task->id}", ['title' => 'Hacked'])
        ->assertNotFound();
    $this->actingAs($attacker)
        ->deleteJson("/api/projects/{$attackerProject->id}/tasks/{$task->id}")
        ->assertNotFound();

    expect($task->fresh())->not->toBeNull()->and($task->fresh()->title)->toBe('Original');
});

test('owner still reaches own task', function () {
    [$leader, $project] = createLeaderAndProject();
    $task = Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id]);

    $this->actingAs($leader)
        ->getJson("/api/projects/{$project->id}/tasks/{$task->id}")
        ->assertOk();
});
