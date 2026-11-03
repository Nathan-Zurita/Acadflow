<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Mural do projeto: post-its e traços de caneta num quadro infinito.
 * `data` guarda a forma de cada item (posição, cor, texto ou os pontos do traço).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('board_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('project_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('type', 10); // note | stroke
            $table->json('data');
            $table->unsignedInteger('z')->default(0);
            $table->timestamps();
            $table->index(['project_id', 'z']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('board_items');
    }
};
