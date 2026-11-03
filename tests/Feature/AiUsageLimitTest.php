<?php

use App\Services\AiPlanService;

test('free user is blocked after the monthly ai limit', function () {
    [$leader, $project] = createLeaderAndProject();
    $leader->forceFill(['plan' => 'free', 'ai_usage_period' => now()->format('Y-m'), 'ai_usage_count' => 5])->save();

    $this->mock(AiPlanService::class)->shouldNotReceive('generatePlan');

    $this->actingAs($leader)
        ->postJson("/api/projects/{$project->id}/ai/generate-plan", ['content' => 'Trabalho X'])
        ->assertStatus(403)
        ->assertJsonPath('limit_reached', 'ai_per_month');
});

test('successful generation counts usage and resets on a new month', function () {
    [$leader, $project] = createLeaderAndProject();
    $leader->forceFill([
        'plan' => 'pro', 'plan_status' => 'active', 'plan_expires_at' => now()->addMonth(),
        'ai_usage_period' => '2020-01', 'ai_usage_count' => 20,
    ])->save();

    $this->mock(AiPlanService::class)->shouldReceive('generatePlan')->once()->andReturn([['title' => 'T']]);

    $this->actingAs($leader)
        ->postJson("/api/projects/{$project->id}/ai/generate-plan", ['content' => 'Trabalho X'])
        ->assertOk();

    expect($leader->fresh()->ai_usage_count)->toBe(1)
        ->and($leader->fresh()->ai_usage_period)->toBe(now()->format('Y-m'));
});
