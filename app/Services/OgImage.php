<?php

namespace App\Services;

use GdImage;

/**
 * Imagens de prévia (Open Graph, 1200×630) para quando um link do AcadFlow é
 * colado no WhatsApp, Instagram, Discord etc. Desenhadas com GD em 2× e
 * reduzidas no fim, para os círculos e as letras saírem suaves.
 *
 * Fontes em resources/fonts (Bricolage Grotesque e Geist, licença OFL). Sem
 * elas, a imagem sai sem texto, mas não quebra.
 */
class OgImage
{
    private const W = 1200;
    private const H = 630;
    private const S = 2; // supersampling

    private const PALETTE = ['#7b4dff', '#ff5fa2', '#3ec7ff', '#ffb547'];
    private const AVATARS = ['#7b4dff', '#ff5fa2', '#3ec7ff', '#22c55e', '#ffb547', '#a78bfa'];

    private GdImage $im;

    /**
     * Prévia do link de convite para um projeto.
     *
     * @param  string[]  $initials  iniciais dos membros (só a primeira letra de cada)
     */
    public function invite(string $project, ?string $inviter, int $members, int $progress, array $initials): string
    {
        $this->canvas();
        $this->sphere(950, 315, 205, $progress / 100);

        $this->text('CONVITE · ACADFLOW', 'geist-semibold', 17, 72, 92, [196, 181, 255]);
        $lead = $inviter ? "{$this->firstName($inviter)} te chamou para o grupo" : 'Você foi chamado para o grupo';
        $this->text($lead, 'geist-medium', 24, 72, 150, [235, 232, 255]);

        // Nome do projeto: grande em até 2 linhas; nome comprido desce o tamanho e usa 3
        $size = 54;
        $lines = $this->wrap($project, 'bricolage-extrabold', $size, 640, 2);
        if (str_ends_with(end($lines), '…')) {
            $size = 44;
            $lines = $this->wrap($project, 'bricolage-extrabold', $size, 640, 3);
        }
        $lh = (int) round($size * 1.22);
        foreach ($lines as $i => $line) {
            $this->text($line, 'bricolage-extrabold', $size, 72, 228 + $i * $lh, [255, 255, 255]);
        }
        $y = 228 + (count($lines) - 1) * $lh;

        // Progresso
        $this->bar(72, $y + 42, 460, 14, $progress / 100);
        $this->text("{$progress}% concluído", 'geist-semibold', 20, 72, $y + 90, [235, 232, 255]);

        // Membros: bolinhas com as iniciais
        $x = 72 + 26;
        $shown = min(5, count($initials));
        foreach (array_slice($initials, 0, 5) as $i => $letter) {
            $this->avatar($x + $i * 40, $y + 148, 26, $letter, self::AVATARS[$i % count(self::AVATARS)]);
        }
        $extra = $members - $shown;
        $label = $members === 1 ? '1 membro' : "{$members} membros";
        $tx = $x + max(0, $shown - 1) * 40 + 26 + 18;
        $this->text($extra > 0 ? "+{$extra} · {$label}" : $label, 'geist-medium', 19, $tx, $y + 155, [200, 196, 230]);

        // Chamada
        $this->pill(72, 540, 'Entrar no grupo  →');
        $this->text('acadflow.online', 'bricolage-extrabold', 22, 1128, 580, [255, 255, 255], 'right');

        return $this->png();
    }

    /** Prévia padrão do site (página inicial e qualquer outro link). */
    public function site(): string
    {
        $this->canvas();
        $this->sphere(950, 315, 215, 0.85);

        $this->text('ACADFLOW', 'geist-semibold', 18, 72, 110, [196, 181, 255]);
        foreach (['Seu trabalho da', 'faculdade sai do caos', 'e vira plano.'] as $i => $line) {
            $color = $i === 2 ? [255, 143, 196] : [255, 255, 255];
            $this->text($line, 'bricolage-extrabold', 56, 72, 210 + $i * 68, $color);
        }
        $this->text('Kanban, calendário, reuniões e uma IA', 'geist-medium', 23, 72, 440, [214, 210, 240]);
        $this->text('que transforma o enunciado em tarefas.', 'geist-medium', 23, 72, 474, [214, 210, 240]);
        $this->pill(72, 530, 'Criar meu projeto grátis  →');

        return $this->png();
    }

    /* ── desenho ─────────────────────────────────────────────────── */

    private function canvas(): void
    {
        $this->im = imagecreatetruecolor(self::W * self::S, self::H * self::S);
        imagealphablending($this->im, true);
        imagefill($this->im, 0, 0, $this->color('#0b0a14'));
        $this->glow(120, 80, 520, [123, 77, 255], 0.55);
        $this->glow(1150, 600, 460, [255, 95, 162], 0.32);
        $this->glow(420, 700, 420, [62, 199, 255], 0.22);
    }

    /** Mancha de luz: círculos concêntricos quase transparentes (gradiente radial). */
    private function glow(int $cx, int $cy, int $r, array $rgb, float $strength): void
    {
        $steps = 36;
        for ($i = $steps; $i >= 1; $i--) {
            $rr = $r * $i / $steps;
            $a = 127 - (int) round(127 * $strength / $steps * 1.6);
            $c = imagecolorallocatealpha($this->im, $rgb[0], $rgb[1], $rgb[2], max(0, min(127, $a)));
            imagefilledellipse($this->im, $cx * self::S, $cy * self::S, (int) ($rr * 2 * self::S), (int) ($rr * 2 * self::S), $c);
        }
    }

    /** A esfera de partículas do AcadFlow, com anéis em volta. Parte em caos = o que falta. */
    private function sphere(int $cx, int $cy, int $r, float $organized): void
    {
        $S = self::S;
        // Anéis inclinados
        imagesetthickness($this->im, 2 * $S);
        foreach ([[1.55, 0.36, 78], [1.3, 0.62, 92], [1.75, 0.22, 100]] as [$sx, $sy, $alpha]) {
            $c = imagecolorallocatealpha($this->im, 170, 150, 255, $alpha);
            imageellipse($this->im, $cx * $S, $cy * $S, (int) ($r * 2 * $sx * $S), (int) ($r * 2 * $sy * $S), $c);
        }
        imagesetthickness($this->im, 1);

        mt_srand(7);
        $n = 900;
        $pal = array_map(fn ($h) => sscanf($h, '#%02x%02x%02x'), self::PALETTE);
        for ($i = 0; $i < $n; $i++) {
            $y = 1 - ($i / ($n - 1)) * 2;
            $rad = sqrt(1 - $y * $y);
            $th = $i * 2.399963;
            $x3 = cos($th) * $rad; $z3 = sin($th) * $rad;
            if (mt_rand() / mt_getrandmax() > $organized) {
                // Fora do lugar: espalhado em volta
                $ang = mt_rand() / mt_getrandmax() * M_PI * 2;
                $dist = 1.15 + mt_rand() / mt_getrandmax() * 0.9;
                $px = $cx + cos($ang) * $r * $dist; $py = $cy + sin($ang) * $r * $dist * 0.7; $depth = 0.4;
            } else {
                $px = $cx + $x3 * $r; $py = $cy + $y * $r; $depth = ($z3 + 1) / 2;
            }
            [$cr, $cg, $cb] = $pal[$i % 4];
            $c = imagecolorallocatealpha($this->im, $cr, $cg, $cb, (int) (70 - $depth * 60));
            $d = (int) ((3 + $depth * 3.2) * $S);
            imagefilledellipse($this->im, (int) ($px * $S), (int) ($py * $S), $d, $d, $c);
        }
    }

    private function bar(int $x, int $y, int $w, int $h, float $v): void
    {
        $this->capsule($x, $y, $w, $h, fn () => imagecolorallocatealpha($this->im, 255, 255, 255, 110));
        $fill = max($h, (int) round($w * max(0, min(1, $v))));
        // Gradiente violeta → rosa
        $this->capsule($x, $y, $fill, $h, fn (float $t) => imagecolorallocate(
            $this->im, (int) (123 + (255 - 123) * $t), (int) (77 + (95 - 77) * $t), (int) (255 + (162 - 255) * $t),
        ));
    }

    /**
     * Cápsula (retângulo de pontas redondas) pintada coluna a coluna, sem
     * sobrepor formas: assim cores com transparência não dobram nas pontas.
     *
     * @param  callable(float): int  $color  cor da coluna (t de 0 a 1)
     */
    private function capsule(int $x, int $y, int $w, int $h, callable $color): void
    {
        $S = self::S;
        $r = $h * $S / 2; $W = $w * $S; $cy = $y * $S + $r;
        for ($i = 0; $i < $W; $i++) {
            $edge = min($i + 0.5, $W - $i - 0.5);
            $half = $edge < $r ? sqrt(max(0, $r * $r - ($r - $edge) ** 2)) : $r;
            imageline($this->im, $x * $S + $i, (int) round($cy - $half), $x * $S + $i, (int) round($cy + $half) - 1, $color($i / $W));
        }
    }

    private function avatar(int $cx, int $cy, int $r, string $letter, string $hex): void
    {
        $S = self::S;
        imagefilledellipse($this->im, $cx * $S, $cy * $S, ($r + 3) * 2 * $S, ($r + 3) * 2 * $S, $this->color('#0b0a14'));
        imagefilledellipse($this->im, $cx * $S, $cy * $S, $r * 2 * $S, $r * 2 * $S, $this->color($hex));
        $this->text(mb_strtoupper($letter), 'bricolage-extrabold', 20, $cx, $cy + 8, [255, 255, 255], 'center');
    }

    private function pill(int $x, int $y, string $label): void
    {
        $w = (int) $this->measure($label, 'geist-semibold', 22) + 56;
        // Gradiente violeta → rosa
        $this->capsule($x, $y, $w, 58, fn (float $t) => imagecolorallocate(
            $this->im, (int) (123 + (193 - 123) * $t), (int) (77 + (60 - 77) * $t), 255,
        ));
        $this->text($label, 'geist-semibold', 22, $x + 28, $y + 38, [255, 255, 255]);
    }

    /* ── texto ───────────────────────────────────────────────────── */

    private function font(string $name): ?string
    {
        $file = [
            'bricolage-extrabold' => 'BricolageGrotesque-ExtraBold.ttf',
            'geist-semibold' => 'Geist-SemiBold.ttf',
            'geist-medium' => 'Geist-Medium.ttf',
        ][$name] ?? null;
        $path = $file ? resource_path("fonts/{$file}") : null;

        return $path && is_file($path) ? $path : null;
    }

    private function measure(string $text, string $font, float $size): float
    {
        $path = $this->font($font);
        if (! $path) return mb_strlen($text) * $size * 0.55;
        $b = imagettfbbox($size * self::S, 0, $path, $text);

        return ($b[2] - $b[0]) / self::S;
    }

    /** @param  int[]  $rgb */
    private function text(string $text, string $font, float $size, int $x, int $y, array $rgb, string $align = 'left'): void
    {
        $path = $this->font($font);
        if (! $path) return;
        $w = $this->measure($text, $font, $size);
        $x = match ($align) { 'right' => $x - $w, 'center' => $x - $w / 2, default => $x };
        $c = imagecolorallocate($this->im, $rgb[0], $rgb[1], $rgb[2]);
        imagettftext($this->im, $size * self::S, 0, (int) ($x * self::S), $y * self::S, $c, $path, $text);
    }

    /** Quebra em até $max linhas; a última ganha reticências se sobrar texto. */
    private function wrap(string $text, string $font, float $size, int $width, int $max): array
    {
        $lines = []; $line = '';
        foreach (preg_split('/\s+/u', trim($text)) as $word) {
            $try = $line === '' ? $word : "{$line} {$word}";
            if ($line !== '' && $this->measure($try, $font, $size) > $width) { $lines[] = $line; $line = $word; } else { $line = $try; }
        }
        if ($line !== '') $lines[] = $line;
        if (count($lines) > $max) {
            $last = implode(' ', array_slice($lines, $max - 1));
            while (mb_strlen($last) > 1 && $this->measure("{$last}…", $font, $size) > $width) $last = mb_substr($last, 0, -1);
            $lines = [...array_slice($lines, 0, $max - 1), rtrim($last).'…'];
        }

        return $lines ?: [''];
    }

    private function firstName(string $name): string
    {
        return strtok(trim($name), ' ') ?: $name;
    }

    private function color(string $hex): int
    {
        [$r, $g, $b] = sscanf($hex, '#%02x%02x%02x');

        return imagecolorallocate($this->im, $r, $g, $b);
    }

    private function png(): string
    {
        $out = imagecreatetruecolor(self::W, self::H);
        imagecopyresampled($out, $this->im, 0, 0, 0, 0, self::W, self::H, self::W * self::S, self::H * self::S);
        ob_start();
        imagepng($out, null, 6);

        return (string) ob_get_clean();
    }
}
