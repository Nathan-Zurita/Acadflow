<?php

use App\Models\Project;
use App\Models\Task;
use App\Models\User;
use Illuminate\Support\Carbon;

afterEach(fn () => Carbon::setTestNow());

it('devolve o ritmo do grupo ao abrir o projeto', function () {
    Carbon::setTestNow('2026-11-05 10:00:00');
    $user = User::factory()->create();
    $project = Project::factory()->create(['owner_id' => $user->id]);
    $project->members()->attach($user->id, ['role' => 'leader']);
    $project->forceFill(['created_at' => '2026-11-01 09:00:00', 'deadline' => '2026-11-11'])->save();

    Task::factory()->count(2)->create(['project_id' => $project->id, 'status' => 'done']);
    Task::factory()->create(['project_id' => $project->id, 'status' => 'review']);
    Task::factory()->count(2)->create(['project_id' => $project->id, 'status' => 'todo']);

    $this->actingAs($user)->getJson("/api/projects/{$project->id}")
        ->assertOk()
        ->assertJsonPath('pace.diff_days', 1)
        ->assertJsonPath('pace.days_left', 6)
        ->assertJsonPath('pace.span_days', 10)
        ->assertJsonPath('pace.start', '2026-11-01')
        ->assertJsonPath('pace.end', '2026-11-11')
        ->assertJsonStructure(['pace' => ['time', 'work', 'diff_days', 'days_left', 'span_days', 'start', 'end']]);
});

it('devolve pace nulo quando o projeto não tem prazo', function () {
    $user = User::factory()->create();
    $project = Project::factory()->create(['owner_id' => $user->id]);
    $project->members()->attach($user->id, ['role' => 'leader']);
    $project->forceFill(['deadline' => null])->save();

    $this->actingAs($user)->getJson("/api/projects/{$project->id}")
        ->assertOk()
        ->assertJsonPath('pace', null);
});

it('não manda o ritmo na listagem de projetos', function () {
    $user = User::factory()->create();
    $project = Project::factory()->create(['owner_id' => $user->id]);
    $project->members()->attach($user->id, ['role' => 'leader']);

    $list = $this->actingAs($user)->getJson('/api/projects')->assertOk()->json();
    expect($list[0])->not->toHaveKey('pace');
});
