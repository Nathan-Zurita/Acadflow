<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** Ensaio da apresentação: ordem de quem fala, tempo de cada um, o ensaio rolando e o último resultado. */
    public function up(): void
    {
        Schema::table('projects', function (Blueprint $table) {
            $table->json('rehearsal')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('projects', function (Blueprint $table) {
            $table->dropColumn('rehearsal');
        });
    }
};
