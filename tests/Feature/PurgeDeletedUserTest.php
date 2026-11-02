<?php

use App\Jobs\PurgeDeletedUser;
use App\Models\Project;
use App\Models\Task;
use App\Models\User;

test('purging a member keeps the tasks they created in a shared project', function () {
    [$leader, $project] = createLeaderAndProject();
    $member = User::factory()->create();
    $project->members()->attach($member->id, ['role' => 'member']);
    $task = Task::factory()->create(['project_id' => $project->id, 'created_by' => $member->id]);

    $member->delete();
    (new PurgeDeletedUser($member->id))->handle();

    expect(Task::find($task->id))->not->toBeNull()
        ->and(User::withTrashed()->find($member->id)->name)->toBe('Usuário removido')
        ->and($project->members()->where('users.id', $member->id)->exists())->toBeFalse();
});

test('purging an owner hands the shared project to another member', function () {
    $owner = User::factory()->create();
    $project = Project::factory()->create(['owner_id' => $owner->id]);
    $project->members()->attach($owner->id, ['role' => 'leader']);
    $mate = User::factory()->create();
    $project->members()->attach($mate->id, ['role' => 'member']);

    $owner->delete();
    (new PurgeDeletedUser($owner->id))->handle();

    $fresh = Project::find($project->id);
    expect($fresh)->not->toBeNull()
        ->and($fresh->owner_id)->toBe($mate->id)
        ->and($fresh->members()->where('users.id', $mate->id)->first()->pivot->role)->toBe('leader');
});

test('purging a user with no shared content removes the account and solo projects', function () {
    [$solo, $project] = createLeaderAndProject();
    Task::factory()->create(['project_id' => $project->id, 'created_by' => $solo->id]);

    $solo->delete();
    (new PurgeDeletedUser($solo->id))->handle();

    expect(User::withTrashed()->find($solo->id))->toBeNull()
        ->and(Project::find($project->id))->toBeNull();
});
