<?php

use App\Models\Task;

// Colunas personalizadas do Kanban usam chaves livres (ex.: "testes"), então
// tasks.status não pode ser um ENUM fixo com as 5 colunas padrão.

test('a task can live in a custom kanban column', function () {
    [$leader, $project] = createLeaderAndProject();
    $project->columns()->create([
        'key' => 'testes', 'label' => 'Testes', 'color' => 'text-slate-400',
        'position' => 99, 'is_default' => false,
    ]);
    $task = Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id]);

    $this->actingAs($leader)
        ->putJson("/api/projects/{$project->id}/tasks/{$task->id}", ['status' => 'testes'])
        ->assertOk();

    expect($task->fresh()->status)->toBe('testes');
});
