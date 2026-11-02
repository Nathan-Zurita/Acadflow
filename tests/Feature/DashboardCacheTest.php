<?php

use App\Models\Task;

// O dashboard fica 5 min em cache; a 2ª leitura (vinda do cache) precisa
// devolver os mesmos projetos — antes voltava como __PHP_Incomplete_Class.
test('dashboard served from cache still lists projects', function () {
    config(['cache.default' => 'file']);
    [$leader, $project] = createLeaderAndProject();
    Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id]);
    \Illuminate\Support\Facades\Cache::forget("dashboard:{$leader->id}");

    $first  = $this->actingAs($leader)->getJson('/api/dashboard')->assertOk()->json('projects');
    $second = $this->actingAs($leader)->getJson('/api/dashboard')->assertOk()->json('projects');

    expect($second)->toBeArray()->toHaveCount(1)
        ->and($second)->toEqual($first)
        ->and($second[0]['id'])->toBe($project->id);
});
