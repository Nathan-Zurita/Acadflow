@php
    /** Relatório de contribuição (Dompdf: layout só com tabelas, sem flex/grid). */
    // Datas com hora (geração) no horário de Brasília; datas puras ficam como estão.
    $tz = 'America/Sao_Paulo';
    $d = fn ($iso) => $iso ? (strlen($iso) === 10 ? \Illuminate\Support\Carbon::parse($iso) : \Illuminate\Support\Carbon::parse($iso)->timezone($tz))->format('d/m/Y') : '—';
    $short = fn ($iso) => $iso ? \Illuminate\Support\Carbon::parse($iso)->format('d/m') : '—';
    $hm = function (int $min, bool $long = false) {
        $h = intdiv($min, 60); $m = str_pad((string) ($min % 60), 2, '0', STR_PAD_LEFT);
        if (! $h) return ($min % 60).'min';
        return $long ? "{$h}h {$m}min" : "{$h}h {$m}";
    };
    $days = fn (int $n) => $n.' '.($n === 1 ? 'dia' : 'dias');
    $situation = fn ($t) => match ($t['situation']) {
        'on_time' => 'no prazo',
        'late' => $days($t['days']).' depois',
        'overdue' => 'atrasada há '.$days($t['days']),
        default => mb_strtolower($t['status']),
    };
    $colors = ['#7b4dff', '#ff5fa2', '#22c55e', '#f59e0b', '#0ea5e9', '#ef4444', '#14b8a6', '#a855f7'];
    $p = $r['project'];
@endphp
<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<title>Relatório de contribuição - {{ $p['name'] }}</title>
<style>
    @page { size: A4; margin: 14mm 13mm 16mm; }
    * { font-family: 'DejaVu Sans', sans-serif; }
    body { color: #16131f; font-size: 9.5pt; margin: 0; }
    .muted { color: #6b6880; }
    .head td { vertical-align: top; }
    .brand { font-size: 9pt; font-weight: bold; color: #6b6880; }
    .brand span { display: inline-block; width: 12px; height: 12px; background: #7b4dff; border-radius: 4px; margin-right: 5px; vertical-align: -2px; }
    h1 { font-size: 15pt; margin: 6px 0 2px; }
    .sub { font-size: 9pt; color: #6b6880; }
    .meta { text-align: right; font-size: 8.5pt; color: #6b6880; line-height: 1.6; }
    .meta b { color: #16131f; }
    .rule { height: 3px; background: #7b4dff; margin: 10px 0 12px; }
    .kpis { width: 100%; border-collapse: separate; border-spacing: 6px 0; margin: 0 -6px 4px; }
    .kpi { background: #f6f4fb; border: 1px solid #e7e4ef; border-radius: 8px; padding: 8px 9px; width: 25%; }
    .kpi b { display: block; font-size: 14pt; }
    .kpi span { font-size: 7.5pt; color: #6b6880; font-weight: bold; }
    h2 { font-size: 9pt; text-transform: uppercase; letter-spacing: 1px; color: #7b4dff; margin: 16px 0 6px; }
    table.list { width: 100%; border-collapse: collapse; }
    table.list th { white-space: nowrap; text-align: left; font-size: 7pt; text-transform: uppercase; color: #6b6880; padding: 5px 4px; border-bottom: 1px solid #e7e4ef; }
    table.list td { padding: 6px 4px; border-bottom: 1px solid #e7e4ef; vertical-align: middle; }
    table.list tr { page-break-inside: avoid; }
    .num { text-align: right; white-space: nowrap; }
    .nowrap { white-space: nowrap; }
    .av { display: inline-block; width: 8px; height: 8px; border-radius: 4px; margin-right: 6px; vertical-align: 1px; }
    .name { font-weight: bold; }
    .role { font-size: 6.5pt; font-weight: bold; color: #7b4dff; background: #efe9ff; border-radius: 6px; padding: 1px 5px; margin-left: 3px; }
    .bar { width: 90px; height: 6px; background: #f1eef8; border-radius: 3px; display: inline-block; vertical-align: middle; }
    .bar i { display: block; height: 6px; background: #7b4dff; border-radius: 3px; }
    .pct { font-weight: bold; display: inline-block; width: 30px; text-align: right; vertical-align: middle; }
    .tag { font-size: 7pt; font-weight: bold; border-radius: 6px; padding: 1px 6px; white-space: nowrap; }
    .on_time { color: #16a34a; background: #e8f7ee; }
    .late, .overdue { color: #dc2626; background: #fdecec; }
    .open { color: #b45309; background: #fdf3e3; }
    .note { margin-top: 12px; padding: 8px 10px; border-radius: 8px; background: #f6f4fb; font-size: 7.5pt; color: #6b6880; line-height: 1.5; page-break-inside: avoid; }
    .signs { width: 100%; margin-top: 30px; border-collapse: separate; border-spacing: 18px 26px; page-break-inside: avoid; }
    .signs td { border-top: 1px solid #b9b5c8; padding-top: 4px; font-size: 8pt; color: #6b6880; width: 50%; }
    .foot { position: fixed; bottom: -9mm; left: 0; right: 0; font-size: 7.5pt; color: #6b6880; border-top: 1px solid #e7e4ef; padding-top: 4px; }
    .code { font-family: 'DejaVu Sans Mono', monospace; color: #16131f; font-weight: bold; }
</style>
</head>
<body>
    <div class="foot">
        Código de verificação: <span class="code">{{ $r['code'] }}</span> · confira em {{ $verifyHost }}
    </div>

    <table class="head" width="100%">
        <tr>
            <td>
                <div class="brand"><span></span>AcadFlow</div>
                <h1>Relatório de contribuição {{ $team ? 'da equipe' : 'do grupo' }}</h1>
                <div class="sub">{{ $p['name'] }}@if ($p['category']) · {{ $p['category'] }}@endif</div>
            </td>
            <td class="meta" width="33%">
                Período: <b>{{ $d($p['started_at']) }} a {{ $d($r['generated_at']) }}</b><br>
                @if ($p['deadline'])Prazo de entrega: <b>{{ $d($p['deadline']) }}</b><br>@endif
                @if ($r['leader'])Líder: <b>{{ $r['leader'] }}</b><br>@endif
                Gerado em <b>{{ \Illuminate\Support\Carbon::parse($r['generated_at'])->timezone($tz)->format('d/m/Y, H:i') }}</b>
            </td>
        </tr>
    </table>
    <div class="rule"></div>

    <table class="kpis">
        <tr>
            <td class="kpi"><b>{{ $r['totals']['done'] }} de {{ $r['totals']['tasks'] }}</b><span>tarefas concluídas</span></td>
            <td class="kpi"><b>{{ $hm($r['totals']['focus_minutes'], true) }}</b><span>de foco registrado</span></td>
            <td class="kpi"><b>{{ $r['totals']['on_time_pct'] === null ? '—' : $r['totals']['on_time_pct'].'%' }}</b><span>entregues no prazo</span></td>
            <td class="kpi"><b>{{ $r['totals']['balance'] === null ? '—' : $r['totals']['balance'].'/100' }}</b><span>equilíbrio {{ $team ? 'da equipe' : 'do grupo' }}</span></td>
        </tr>
    </table>

    <h2>Participação de cada um</h2>
    <table class="list">
        <thead>
            <tr><th>Membro</th><th>Participação</th><th class="num">Concluídas</th><th class="num">No prazo</th><th class="num">Foco</th><th class="num">Comentários</th><th class="num">Arquivos</th></tr>
        </thead>
        <tbody>
            @foreach ($r['members'] as $i => $m)
                <tr>
                    <td><span class="av" style="background: {{ $colors[$i % count($colors)] }}"></span><span class="name">{{ $m['name'] }}</span>@if ($m['leader'])<span class="role">líder</span>@endif</td>
                    <td class="nowrap"><span class="bar"><i style="width: {{ max(0, min(100, $m['share'])) }}%"></i></span> <span class="pct">{{ $m['share'] }}%</span></td>
                    <td class="num">{{ $m['done'] }}</td>
                    <td class="num">{{ $m['dated_done'] ? $m['on_time'].' de '.$m['dated_done'] : '—' }}</td>
                    <td class="num">{{ $m['focus_minutes'] ? $hm($m['focus_minutes']) : '—' }}</td>
                    <td class="num">{{ $m['comments'] }}</td>
                    <td class="num">{{ $m['files'] }}</td>
                </tr>
            @endforeach
        </tbody>
    </table>

    <h2>Quem fez cada tarefa</h2>
    @if (count($r['tasks']))
        <table class="list">
            <thead><tr><th>Tarefa</th><th>Responsável</th><th>Prazo</th><th>Concluída em</th><th>Situação</th></tr></thead>
            <tbody>
                @foreach ($r['tasks'] as $t)
                    <tr>
                        <td>{{ $t['title'] }}</td>
                        <td>{{ count($t['who']) ? implode(', ', $t['who']) : '—' }}</td>
                        <td class="nowrap">{{ $short($t['due_date']) }}</td>
                        <td class="nowrap">{{ $short($t['done_at']) }}</td>
                        <td><span class="tag {{ $t['situation'] }}">{{ $situation($t) }}</span></td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    @else
        <p class="muted">{{ $team ? 'A equipe' : 'O grupo' }} ainda não criou tarefas.</p>
    @endif

    <div class="note">
        <b>Como a participação é calculada:</b> tarefas concluídas (divididas entre os responsáveis, com peso pela prioridade),
        horas de foco registradas no cronômetro, comentários nas tarefas e arquivos enviados, descontando tarefas atrasadas em aberto.
        Os números vêm do que {{ $team ? 'a equipe' : 'o grupo' }} registrou no AcadFlow durante {{ $team ? 'o projeto' : 'o trabalho' }}.
    </div>

    <table class="signs">
        @foreach (array_chunk($r['members'], 2) as $pair)
            <tr>
                @foreach ($pair as $m)<td>{{ $m['name'] }}</td>@endforeach
                @if (count($pair) === 1)<td style="border: 0"></td>@endif
            </tr>
        @endforeach
    </table>
</body>
</html>
