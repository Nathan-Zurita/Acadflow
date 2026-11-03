<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Conformidade legal:
     *  - prova do aceite dos Termos e da Privacidade (data e versão);
     *  - data da contratação e do pagamento, para o arrependimento de 7 dias;
     *  - registros de acesso (data, hora e IP) guardados por 6 meses (Marco Civil).
     */
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->timestamp('terms_accepted_at')->nullable();
            $table->string('terms_version', 20)->nullable();
            $table->timestamp('plan_contracted_at')->nullable();
            $table->timestamp('asaas_last_payment_at')->nullable();
        });

        Schema::create('access_logs', function (Blueprint $table) {
            $table->id();
            // Sem chave estrangeira: o registro fica os 6 meses mesmo se a conta for apagada
            $table->unsignedBigInteger('user_id')->nullable()->index();
            $table->string('ip', 45);
            $table->string('event', 20)->default('access'); // login, access
            $table->string('user_agent', 255)->nullable();
            $table->timestamp('created_at')->index();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('access_logs');
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['terms_accepted_at', 'terms_version', 'plan_contracted_at', 'asaas_last_payment_at']);
        });
    }
};
