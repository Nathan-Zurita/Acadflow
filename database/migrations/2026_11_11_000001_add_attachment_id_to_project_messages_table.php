<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Conversa do grupo: a mensagem pode levar um anexo (foto ou arquivo) enviado
 * pelo fluxo de anexos do projeto. Se o arquivo for apagado em Arquivos, a
 * mensagem fica e o anexo some dela.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('project_messages', function (Blueprint $table) {
            $table->foreignId('attachment_id')->nullable()->after('task_id')
                ->constrained('attachments')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('project_messages', function (Blueprint $table) {
            $table->dropConstrainedForeignId('attachment_id');
        });
    }
};
