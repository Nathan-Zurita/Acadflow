<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Cada relatório de contribuição gerado fica guardado com um código, para o
 * professor conferir em /verificar que os números não foram editados.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('contribution_reports', function (Blueprint $table) {
            $table->id();
            $table->string('code', 16)->unique();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->unsignedBigInteger('generated_by')->nullable();
            $table->char('hash', 40);
            $table->json('payload');
            $table->timestamps();
            $table->index(['project_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contribution_reports');
    }
};
