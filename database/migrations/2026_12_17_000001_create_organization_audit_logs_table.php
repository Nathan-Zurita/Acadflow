<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Registro de auditoria da organização (Business): quem convidou, entrou, saiu,
 * foi removido, mudou de papel, criou ou apagou projetos e exportou dados.
 * O nome de quem fez fica gravado, para o registro continuar legível mesmo
 * depois que a conta for apagada.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('organization_audit_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('actor_name', 120)->nullable();
            $table->string('action', 48);
            $table->json('meta')->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->index(['organization_id', 'id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('organization_audit_logs');
    }
};
