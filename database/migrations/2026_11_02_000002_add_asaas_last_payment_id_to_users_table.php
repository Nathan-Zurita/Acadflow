<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Idempotência do webhook do ASAAS: PAYMENT_CONFIRMED e PAYMENT_RECEIVED chegam
 * para a mesma cobrança (no cartão, com ~30 dias de diferença). Guardamos o id
 * da última cobrança processada para não estender o plano duas vezes.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('asaas_last_payment_id')->nullable()->after('asaas_subscription_id');
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('asaas_last_payment_id');
        });
    }
};
