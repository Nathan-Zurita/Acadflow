<?php

namespace App\Http\Middleware;

use App\Models\AccessLog;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/** Anota o acesso de quem está logado (Marco Civil, art. 15). Não guarda o que a pessoa fez, só quando e de onde. */
class LogAccess
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        if ($user = $request->user()) {
            try {
                AccessLog::recordThrottled($user->id, $request->ip(), $request->userAgent());
            } catch (\Throwable) {
                // Registrar o acesso nunca pode derrubar o app
            }
        }

        return $response;
    }
}
