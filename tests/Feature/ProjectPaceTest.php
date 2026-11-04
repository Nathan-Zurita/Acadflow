<?php

use App\Models\Project;
use App\Models\Task;
use App\Support\ProjectPace;
use Illuminate\Support\Carbon;

afterEach(fn () => Carbon::setTestNow());

it('compara o prazo que passou com o trabalho feito', function () {
    Carbon::setTestNow('2026-11-05 10:00:00');
    $project = Project::factory()->create();
    $project->forceFill(['created_at' => '2026-11-01 09:00:00', 'deadline' => '2026-11-11'])->save();

    // 4 de 10 dias passaram (40%); 2 feitas + 1 em revisão de 5 = 50% → 1 dia adiantado
    Task::factory()->count(2)->create(['project_id' => $project->id, 'status' => 'done']);
    Task::factory()->create(['project_id' => $project->id, 'status' => 'review']);
    Task::factory()->count(2)->create(['project_id' => $project->id, 'status' => 'todo']);

    $pace = ProjectPace::for($project->fresh());
    expect($pace['time'])->toBe(0.4)
        ->and($pace['work'])->toBe(0.5)
        ->and($pace['diff_days'])->toBe(1)
        ->and($pace['days_left'])->toBe(6)
        ->and($pace['span_days'])->toBe(10);
});

it('fica atrás do ritmo quando nada foi feito', function () {
    Carbon::setTestNow('2026-11-06 10:00:00');
    $project = Project::factory()->create();
    $project->forceFill(['created_at' => '2026-11-01 09:00:00', 'deadline' => '2026-11-11'])->save();
    Task::factory()->count(3)->create(['project_id' => $project->id, 'status' => 'todo']);

    expect(ProjectPace::for($project->fresh())['diff_days'])->toBe(-5);
});

it('não calcula sem prazo de entrega', function () {
    $project = Project::factory()->create();
    $project->forceFill(['deadline' => null])->save();

    expect(ProjectPace::for($project->fresh()))->toBeNull();
});
