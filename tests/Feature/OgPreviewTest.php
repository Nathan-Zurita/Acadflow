<?php

use App\Models\ProjectInviteToken;
use App\Models\User;

it('o link de convite já sai com o título e a imagem do projeto', function () {
    [$leader, $project] = createLeaderAndProject();
    $leader->update(['name' => 'Bruna Lima']);
    $project->update(['name' => 'Seminário de Física']);
    $colega = User::factory()->create();
    $project->members()->attach($colega->id, ['role' => 'member']);
    ProjectInviteToken::factory()->create([
        'project_id' => $project->id, 'created_by' => $leader->id, 'token' => str_repeat('c', 64), 'expires_at' => now()->addDay(),
    ]);

    $html = $this->get('/invite/'.str_repeat('c', 64))->assertOk()->getContent();

    expect($html)->toContain('<meta property="og:title" content="Convite para o grupo: Seminário de Física">')
        ->toContain('Bruna te chamou para o grupo no AcadFlow. 2 membros')
        ->toContain('/og/invite/'.str_repeat('c', 64).'.png');
});

it('gera a imagem do convite em png', function () {
    [$leader, $project] = createLeaderAndProject();
    ProjectInviteToken::factory()->create([
        'project_id' => $project->id, 'created_by' => $leader->id, 'token' => str_repeat('d', 64), 'expires_at' => now()->addDay(),
    ]);

    $res = $this->get('/og/invite/'.str_repeat('d', 64).'.png')->assertOk()->assertHeader('Content-Type', 'image/png');

    [$w, $h] = getimagesizefromstring($res->getContent());
    expect([$w, $h])->toBe([1200, 630]);
});

it('convite inválido mostra a prévia padrão do site, sem dados de projeto', function () {
    $html = $this->get('/invite/'.str_repeat('z', 64))->assertOk()->getContent();

    expect($html)->toContain('og:title" content="AcadFlow: seu trabalho da faculdade sai do caos e vira plano"')
        ->not->toContain('Convite para o grupo');
    $this->get('/og/invite/'.str_repeat('z', 64).'.png')->assertOk()->assertHeader('Content-Type', 'image/png');
});
