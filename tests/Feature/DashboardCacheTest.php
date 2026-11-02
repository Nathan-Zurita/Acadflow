<?php

use App\Models\Task;

// O dashboard fica 5 min em cache; a 2ª leitura (vinda do cache) precisa
// devolver os mesmos projetos — antes voltava como __PHP_Incomplete_Class.
test('dashboard served from cache still lists projects', function () {
    // Cache em arquivo (serializa de verdade), mas numa pasta só do teste:
    // na pasta normal, o painel de teste ficava em cache para o usuário de
    // mesmo id no ambiente local.
    $dir = storage_path('framework/cache/testing-'.uniqid());
    config(['cache.default' => 'file', 'cache.stores.file.path' => $dir]);
    [$leader, $project] = createLeaderAndProject();
    Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id]);

    try {
        $first  = $this->actingAs($leader)->getJson('/api/dashboard')->assertOk()->json('projects');
        $second = $this->actingAs($leader)->getJson('/api/dashboard')->assertOk()->json('projects');

        expect($second)->toBeArray()->toHaveCount(1)
            ->and($second)->toEqual($first)
            ->and($second[0]['id'])->toBe($project->id);
    } finally {
        \Illuminate\Support\Facades\File::deleteDirectory($dir);
    }
});
