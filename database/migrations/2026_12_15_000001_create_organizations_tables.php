<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Organização (plano Business): a empresa vira dona dos projetos e das pessoas.
 *
 * - organizations: uma por dono (quem assina o Business e responde pela cobrança).
 * - organization_members: cada pessoa está em no máximo uma organização.
 * - organization_invitations: convites por e-mail (o token fica só como hash).
 * - projects.organization_id: projeto da organização (null = projeto pessoal).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('organizations', function (Blueprint $table) {
            $table->id();
            $table->string('name', 120);
            $table->foreignId('owner_id')->unique()->constrained('users')->cascadeOnDelete();
            // Link de convite (qualquer pessoa com o link entra, enquanto houver vaga)
            $table->string('invite_token', 64)->nullable()->unique();
            // Cota de IA compartilhada da organização (mês corrente)
            $table->string('ai_usage_period', 7)->nullable();
            $table->unsignedInteger('ai_usage_count')->default(0);
            $table->timestamps();
        });

        Schema::create('organization_members', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->foreignId('user_id')->unique()->constrained()->cascadeOnDelete();
            $table->string('role', 16)->default('member'); // owner | admin | member
            $table->timestamps();
            $table->index(['organization_id', 'role']);
        });

        Schema::create('organization_invitations', function (Blueprint $table) {
            $table->id();
            $table->foreignId('organization_id')->constrained()->cascadeOnDelete();
            $table->string('email');
            $table->string('role', 16)->default('member'); // admin | member
            $table->string('token_hash', 64)->unique();
            $table->foreignId('invited_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('expires_at');
            $table->timestamps();
            $table->index(['organization_id', 'email']);
        });

        Schema::table('projects', function (Blueprint $table) {
            $table->foreignId('organization_id')->nullable()->after('owner_id')->constrained()->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('projects', function (Blueprint $table) {
            $table->dropConstrainedForeignId('organization_id');
        });
        Schema::dropIfExists('organization_invitations');
        Schema::dropIfExists('organization_members');
        Schema::dropIfExists('organizations');
    }
};
