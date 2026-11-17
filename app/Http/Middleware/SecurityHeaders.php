<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Cabeçalhos de segurança (OWASP) aplicados a todas as respostas.
 *
 * A CSP é enviada em modo Report-Only por padrão (não quebra a SPA); defina
 * CSP_ENFORCE=true para passar a bloquear após validar o relatório em produção.
 */
class SecurityHeaders
{
    public function handle(Request $request, Closure $next): Response
    {
        $response = $next($request);

        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('X-Frame-Options', 'DENY');
        $response->headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');
        $response->headers->set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), browsing-topics=()');
        $response->headers->set('X-Permitted-Cross-Domain-Policies', 'none');

        // HSTS só faz sentido sob HTTPS.
        if ($request->secure()) {
            $response->headers->set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
        }

        $header = config('app.csp_enforce', env('CSP_ENFORCE', false))
            ? 'Content-Security-Policy'
            : 'Content-Security-Policy-Report-Only';

        $response->headers->set($header, $this->contentSecurityPolicy());

        return $response;
    }

    private function contentSecurityPolicy(): string
    {
        $connect = ['\'self\''];

        // Permite o WebSocket do Reverb (notificações em tempo real), se configurado.
        if ($host = env('REVERB_HOST')) {
            $scheme = env('REVERB_SCHEME', 'https') === 'https' ? 'wss' : 'ws';
            $port = env('REVERB_PORT');
            $origin = $scheme.'://'.$host.($port ? ':'.$port : '');
            $connect[] = $origin;
            $connect[] = (env('REVERB_SCHEME', 'https') === 'https' ? 'https' : 'http').'://'.$host.($port ? ':'.$port : '');
        }

        // Pusher (tempo real em produção): WebSocket e fallback HTTP do cluster
        // (via config: com config:cache, env() fora dos arquivos de config vem vazio)
        if (config('broadcasting.default') === 'pusher' && ($cluster = config('broadcasting.connections.pusher.options.cluster'))) {
            $connect[] = 'wss://ws-'.$cluster.'.pusher.com';
            $connect[] = 'https://sockjs-'.$cluster.'.pusher.com';
        }

        // GoatCounter (estatísticas anônimas): o script vem do CDN dele e a contagem
        // vai para o subdomínio configurado. Só entra na política quando está ligado.
        $scripts = ['\'self\'', '\'sha256-94Zed7n3ALfY5okGF86advHPcJUmV//5K4glNkYG4Ak=\''];
        if (($gc = config('services.goatcounter.url')) && ($gcHost = parse_url($gc, PHP_URL_HOST))) {
            $scripts[] = 'https://gc.zgo.at';
            $connect[] = 'https://'.$gcHost;
        }

        // GA4 só é baixado após consentimento, mas os domínios precisam estar
        // na CSP para que a coleta funcione quando estiver configurada.
        if (config('services.google_analytics.enabled') && config('services.google_analytics.measurement_id')) {
            $scripts[] = 'https://www.googletagmanager.com';
            $connect[] = 'https://www.google-analytics.com';
            $connect[] = 'https://region1.google-analytics.com';
        }

        $directives = [
            "default-src 'self'",
            "base-uri 'self'",
            "object-src 'none'",
            "frame-ancestors 'none'",
            "form-action 'self'",
            // O hash é do script inline do app.blade.php que aplica o tema antes de pintar
            // (se o script mudar, recalcule: base64 do SHA-256 do conteúdo exato).
            'script-src '.implode(' ', $scripts),
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
            "font-src 'self' https://fonts.gstatic.com data:",
            "img-src 'self' data: blob: https:",
            'connect-src '.implode(' ', $connect),
        ];

        return implode('; ', $directives);
    }
}
