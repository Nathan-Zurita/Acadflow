<?php

it('sem GOATCOUNTER_URL não carrega estatísticas nem libera o domínio na CSP', function () {
    config(['services.goatcounter.url' => null]);

    $res = $this->get('/')->assertOk();
    $csp = $res->headers->get('Content-Security-Policy-Report-Only') ?? $res->headers->get('Content-Security-Policy');

    expect($res->getContent())->not->toContain('name="goatcounter"');
    expect($csp)->not->toContain('gc.zgo.at')->not->toContain('goatcounter.com');
});

it('com GOATCOUNTER_URL publica a meta e libera script e contagem na CSP', function () {
    config(['services.goatcounter.url' => 'https://acadflow-teste.goatcounter.com/count']);

    $res = $this->get('/')->assertOk();
    $csp = $res->headers->get('Content-Security-Policy-Report-Only') ?? $res->headers->get('Content-Security-Policy');

    expect($res->getContent())->toContain('<meta name="goatcounter" content="https://acadflow-teste.goatcounter.com/count">');
    expect($csp)->toContain('https://gc.zgo.at')
        ->toContain('connect-src')
        ->toContain('https://acadflow-teste.goatcounter.com');
});
