<?php

use App\Models\User;

test('free group cannot exceed the member limit', function () {
    [$leader, $project] = createLeaderAndProject();
    $leader->forceFill(['plan' => 'free'])->save();
    // Enche o grupo até o limite grátis (o líder já conta como membro).
    $limit = config('plans.plans.free.limits.members');
    User::factory()->count($limit - 1)->create()->each(fn ($u) => $project->members()->attach($u->id, ['role' => 'member']));
    $extra = User::factory()->create();

    $this->actingAs($leader)
        ->postJson("/api/projects/{$project->id}/members", ['user_id' => $extra->id])
        ->assertStatus(403)
        ->assertJsonPath('limit_reached', 'members');

    expect($project->members()->count())->toBe($limit);
});

test('free group below the limit can add a member', function () {
    [$leader, $project] = createLeaderAndProject();
    $leader->forceFill(['plan' => 'free'])->save();
    $new = User::factory()->create();

    $this->actingAs($leader)
        ->postJson("/api/projects/{$project->id}/members", ['user_id' => $new->id])
        ->assertSuccessful();
});
