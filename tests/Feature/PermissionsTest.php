<?php

use App\Models\Task;
use App\Models\User;

test('user search does not list strangers by partial name', function () {
    [$me, $project] = createLeaderAndProject();
    $mate = User::factory()->create(['name' => 'Colega Silva']);
    $project->members()->attach($mate->id, ['role' => 'member']);
    User::factory()->create(['name' => 'Estranho Silva']);

    $names = collect($this->actingAs($me)->getJson('/api/users/search?q=Silva')->json())->pluck('name');

    expect($names->all())->toBe(['Colega Silva']);
});

test('user search finds anyone by exact email', function () {
    [$me] = createLeaderAndProject();
    $new = User::factory()->create(['email' => 'novo@exemplo.com']);

    $this->actingAs($me)->getJson('/api/users/search?q=novo@exemplo.com')
        ->assertOk()->assertJsonPath('0.id', $new->id);
});

test('member cannot edit a meeting created by someone else', function () {
    [$leader, $project] = createLeaderAndProject();
    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);
    $meeting = $project->meetings()->create([
        'created_by' => $leader->id, 'title' => 'Reunião', 'scheduled_at' => now()->addDay(),
    ]);

    $this->actingAs($member)
        ->putJson("/api/projects/{$project->id}/meetings/{$meeting->id}", ['title' => 'Alterada', 'scheduled_at' => now()->addDays(2)->toISOString()])
        ->assertForbidden();
});

test('removed member no longer sees the project tasks in my tasks', function () {
    [$leader, $project] = createLeaderAndProject();
    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);
    $task = Task::factory()->create(['project_id' => $project->id, 'created_by' => $leader->id]);
    $task->assignees()->attach($member->id);

    $project->members()->detach($member->id);

    $ids = collect($this->actingAs($member)->getJson('/api/my-tasks')->json())->pluck('id');
    expect($ids->contains($task->id))->toBeFalse();
});
