<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        channels: __DIR__.'/../routes/channels.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->statefulApi();
        // Atrás do proxy HTTPS da hospedagem (Render etc.): confia no
        // X-Forwarded-Proto para gerar URLs/cookies como https.
        $middleware->trustProxies(at: '*');
        // Visitante não autenticado vai para a tela de login da SPA (não há
        // rota nomeada "login"; sem isto o middleware auth gerava erro 500).
        // Rotas api/* continuam respondendo 401 em JSON.
        $middleware->redirectGuestsTo('/login');
        $middleware->web(append: [
            \App\Http\Middleware\HandleInertiaRequests::class,
        ]);
        // Cabeçalhos de segurança em todas as respostas (web + api).
        $middleware->append(\App\Http\Middleware\SecurityHeaders::class);
        // Registro de acesso de quem está logado (Marco Civil, art. 15)
        $middleware->alias(['log.access' => \App\Http\Middleware\LogAccess::class]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*'),
        );
    })->create();
