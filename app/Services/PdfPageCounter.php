<?php

namespace App\Services;

/**
 * Conta as páginas de um PDF sem biblioteca externa — o suficiente para
 * aplicar o limite de páginas da IA por plano (cada página custa tokens).
 *
 * Lê o /Count da árvore de páginas (o maior é a raiz) e, se não achar, conta
 * os objetos /Type /Page. PDFs modernos guardam esses objetos comprimidos em
 * "object streams" (/ObjStm), então eles também são descomprimidos e lidos.
 */
class PdfPageCounter
{
    /** Número de páginas, ou null se não der para descobrir. */
    public function count(string $path): ?int
    {
        $raw = @file_get_contents($path);
        if ($raw === false || $raw === '') {
            return null;
        }

        $chunks = [$raw, ...$this->objectStreams($raw)];

        $root = 0;
        $leaves = 0;
        foreach ($chunks as $chunk) {
            $root = max($root, $this->rootCount($chunk));
            $leaves += preg_match_all('/\/Type\s*\/Page(?![A-Za-z])/', $chunk);
        }

        $pages = $root > 0 ? $root : $leaves;

        return $pages > 0 ? $pages : null;
    }

    /** Conteúdo descomprimido de cada /ObjStm do arquivo. */
    private function objectStreams(string $raw): array
    {
        if (! preg_match_all('/\/Type\s*\/ObjStm\b/', $raw, $matches, PREG_OFFSET_CAPTURE)) {
            return [];
        }

        $out = [];
        foreach ($matches[0] as [, $offset]) {
            $start = strpos($raw, 'stream', $offset);
            if ($start === false) {
                continue;
            }
            $start += strlen('stream');
            if (($raw[$start] ?? '') === "\r") {
                $start++;
            }
            if (($raw[$start] ?? '') === "\n") {
                $start++;
            }

            $end = strpos($raw, 'endstream', $start);
            if ($end === false) {
                continue;
            }

            // FlateDecode = zlib; o gzuncompress ignora o fim de linha antes do endstream.
            $data = @gzuncompress(substr($raw, $start, $end - $start));
            if ($data !== false) {
                $out[] = $data;
            }
        }

        return $out;
    }

    /** Maior /Count entre os dicionários /Type /Pages do trecho. */
    private function rootCount(string $chunk): int
    {
        if (! preg_match_all('/\/Type\s*\/Pages\b/', $chunk, $matches, PREG_OFFSET_CAPTURE)) {
            return 0;
        }

        $max = 0;
        foreach ($matches[0] as [, $offset]) {
            // Offset negativo = busca para trás a partir do /Type, sem copiar o arquivo.
            $dictStart = $offset > 0 ? strrpos($chunk, '<<', $offset - strlen($chunk)) : false;
            $dictEnd = strpos($chunk, '>>', $offset);
            if ($dictStart === false || $dictEnd === false) {
                continue;
            }

            $dict = substr($chunk, $dictStart, $dictEnd - $dictStart);
            if (preg_match('/\/Count\s+(\d+)/', $dict, $count)) {
                $max = max($max, (int) $count[1]);
            }
        }

        return $max;
    }
}
