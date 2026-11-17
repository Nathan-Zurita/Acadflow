<?php

it('não publica GA4 nem libera os domínios quando está desabilitado', function () {
    config([
        'services.google_analytics.enabled' => false,
        'services.google_analytics.measurement_id' => 'G-TEST123456',
    ]);

    $response = $this->get('/')->assertOk();
    $csp = $response->headers->get('Content-Security-Policy-Report-Only')
        ?? $response->headers->get('Content-Security-Policy');

    expect($response->getContent())->not->toContain('name="ga-measurement-id"');
    expect($csp)->not->toContain('googletagmanager.com')->not->toContain('google-analytics.com');
});

it('publica a configuração GA4 e a CSP somente quando habilitado e configurado', function () {
    config([
        'services.google_analytics.enabled' => true,
        'services.google_analytics.measurement_id' => 'G-TEST123456',
    ]);

    $response = $this->get('/')->assertOk();
    $csp = $response->headers->get('Content-Security-Policy-Report-Only')
        ?? $response->headers->get('Content-Security-Policy');

    expect($response->getContent())->toContain('<meta name="ga-measurement-id" content="G-TEST123456">');
    expect($csp)->toContain('https://www.googletagmanager.com')
        ->toContain('https://www.google-analytics.com')
        ->toContain('https://region1.google-analytics.com');
});

it('indexa apenas páginas públicas selecionadas e fornece sitemap sem áreas privadas', function () {
    $this->get('/')->assertOk()
        ->assertSee('<meta name="robots" content="index,follow">', false)
        ->assertSee('<link rel="canonical" href="'.url('/').'">', false);

    $this->get('/projects/123/kanban')->assertOk()
        ->assertSee('<meta name="robots" content="noindex,nofollow">', false)
        ->assertDontSee('<link rel="canonical"', false);

    $xml = $this->get('/sitemap.xml')->assertOk()
        ->assertHeader('Content-Type', 'application/xml; charset=UTF-8')
        ->getContent();

    expect($xml)->toContain(url('/'), url('/termos'), url('/privacidade'))
        ->not->toContain('/projects')
        ->not->toContain('/login');
});

it('bloqueia caminhos privados no robots e anuncia o sitemap', function () {
    $robots = file_get_contents(public_path('robots.txt'));

    expect($robots)->toContain('Disallow: /api/')
        ->toContain('Disallow: /projects')
        ->toContain('Sitemap: https://acadflow.online/sitemap.xml');
});

it('usa o formato oficial da fila gtag para que comandos sejam processados', function () {
    $analytics = file_get_contents(resource_path('js/analytics.ts'));

    expect($analytics)->toContain('dataLayer?.push(arguments)')
        ->not->toContain('dataLayer?.push(args)');
});
