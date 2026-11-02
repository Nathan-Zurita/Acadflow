<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * tasks.status era um ENUM com as 5 colunas padrão, mas o Kanban permite
 * colunas personalizadas (project_columns.key livre, ex.: "testes"). No MySQL
 * estrito, mover/criar tarefa numa coluna nova falhava com "Data truncated".
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tasks', function (Blueprint $table) {
            $table->string('status', 64)->default('backlog')->change();
        });
    }

    public function down(): void
    {
        Schema::table('tasks', function (Blueprint $table) {
            $table->enum('status', ['backlog', 'pending', 'in_progress', 'review', 'done'])->default('backlog')->change();
        });
    }
};
