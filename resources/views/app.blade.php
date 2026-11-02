<!DOCTYPE html>
<html lang="pt-BR">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>AcadFlow</title>
    <meta name="description" content="AcadFlow: Kanban, calendário, reuniões e uma IA que transforma o enunciado em tarefas. Organização acadêmica para o seu grupo.">
    <link rel="icon" type="image/png" href="/imagem/acadflow.png">
    {{-- Tema (claro/noturno) aplicado antes de pintar, para não piscar --}}
    <script>try { var t = localStorage.getItem('acadflow-theme'); document.documentElement.dataset.theme = t || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'); } catch (e) {}</script>
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
    <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-25..0">
    @vite(['resources/css/app.css', 'resources/js/app.ts'])
    @inertiaHead
</head>
<body class="antialiased">
    @inertia
</body>
</html>
