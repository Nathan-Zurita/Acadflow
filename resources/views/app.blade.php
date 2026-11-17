<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <title>AcadFlow</title>
    {{-- App instalável (PWA): ícone na tela inicial, tela cheia, aviso de sem internet --}}
    <link rel="manifest" href="/manifest.webmanifest">
    <meta name="theme-color" content="#0b0a14">
    <meta name="mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-capable" content="yes">
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
    <meta name="apple-mobile-web-app-title" content="AcadFlow">
    <link rel="apple-touch-icon" href="/pwa/apple-touch-icon.png">
    <meta name="description" content="AcadFlow: Kanban, calendário, reuniões e uma IA que transforma o enunciado em tarefas. Organização acadêmica para o seu grupo.">
    @php
        $indexable = request()->is('/') || request()->is('termos') || request()->is('privacidade');
    @endphp
    <meta name="robots" content="{{ $indexable ? 'index,follow' : 'noindex,nofollow' }}">
    @if ($indexable)
    <link rel="canonical" href="{{ url(request()->path() === '/' ? '/' : request()->path()) }}">
    @endif
    <link rel="icon" type="image/png" href="/imagem/acadflow.png">
    {{-- Prévia do link (WhatsApp, Instagram, Discord…): o convite traz o próprio projeto --}}
    @php
        $og = $og ?? [
            'title' => 'AcadFlow: seu trabalho da faculdade sai do caos e vira plano',
            'description' => 'Kanban, calendário, reuniões e uma IA que transforma o enunciado em tarefas. Feito para estudante.',
            'image' => route('og.site'),
            'url' => url('/'),
        ];
    @endphp
    <meta property="og:site_name" content="AcadFlow">
    <meta property="og:type" content="website">
    <meta property="og:locale" content="pt_BR">
    <meta property="og:title" content="{{ $og['title'] }}">
    <meta property="og:description" content="{{ $og['description'] }}">
    <meta property="og:url" content="{{ $og['url'] }}">
    <meta property="og:image" content="{{ $og['image'] }}">
    <meta property="og:image:type" content="image/png">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="{{ $og['title'] }}">
    <meta name="twitter:description" content="{{ $og['description'] }}">
    {{-- Estatísticas anônimas (GoatCounter): só liga quando GOATCOUNTER_URL está definida --}}
    @if ($goatcounter = config('services.goatcounter.url'))
    <meta name="goatcounter" content="{{ $goatcounter }}">
    @endif
    {{-- GA4 é carregado pelo cliente somente após consentimento analítico. --}}
    @if (config('services.google_analytics.enabled') && ($gaId = config('services.google_analytics.measurement_id')))
    <meta name="ga-measurement-id" content="{{ $gaId }}">
    @endif
    @if ($authEvent = session()->pull('analytics.auth_event'))
    <meta name="analytics-auth-event" content="{{ $authEvent }}">
    @endif
    {{-- Tema (claro/noturno) aplicado antes de pintar, para não piscar --}}
    <script>try { var t = localStorage.getItem('acadflow-theme'); document.documentElement.dataset.theme = t || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); } catch (e) {}</script>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-25..0&display=block">
    @vite(['resources/css/app.css', 'resources/js/app.ts'])
    @inertiaHead
</head>
<body class="antialiased">
    @inertia
</body>
</html>
