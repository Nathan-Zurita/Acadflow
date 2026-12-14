<?php

use App\Http\Controllers\Api\AiPlanController;
use App\Http\Controllers\Api\AttachmentController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\InviteController;
use App\Http\Controllers\Api\MeetingController;
use App\Http\Controllers\Api\NoteController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\OrganizationController;
use App\Http\Controllers\Api\OrganizationExportController;
use App\Http\Controllers\Api\OrganizationInvitationController;
use App\Http\Controllers\Api\ProjectColumnController;
use App\Http\Controllers\Api\ProjectController;
use App\Http\Controllers\Api\ProjectInvitationController;
use App\Http\Controllers\Api\SubscriptionController;
use App\Http\Controllers\Api\TaskChecklistController;
use App\Http\Controllers\Api\TaskCommentController;
use App\Http\Controllers\Api\TaskController;
use App\Http\Controllers\Api\TaskTimeLogController;
use App\Http\Controllers\Api\WebhookController;
use App\Http\Controllers\CronController;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\Route;

// Public — no auth required
Route::get('invite/{token}', [InviteController::class, 'info'])->name('invite.info');
// Prévia do convite para a organização (Business): pública, para quem ainda não entrou.
Route::get('org-invite/{token}', [OrganizationInvitationController::class, 'info'])->middleware('throttle:30,1')->name('org-invite.info');
// Preços e limites dos planos para a página inicial (mesmo catálogo da cobrança)
Route::get('public/plans', [SubscriptionController::class, 'catalog'])->middleware('throttle:60,1')->name('plans.catalog');
// Professor confere o código impresso no relatório de contribuição
Route::get('public/reports/{code}', [\App\Http\Controllers\Api\ContributionReportController::class, 'verify'])->middleware('throttle:30,1')->name('reports.verify');
// Quem vende e como falar com ele (rodapé e documentos legais)
Route::get('public/legal', [\App\Http\Controllers\Api\LegalController::class, 'info'])->middleware('throttle:60,1')->name('legal.info');
// Aceite da versão atual dos Termos/Privacidade (vale também antes de confirmar o e-mail)
Route::middleware('auth:sanctum')->post('account/terms', [\App\Http\Controllers\Api\LegalController::class, 'accept'])->name('account.terms');

// Webhook do ASAAS — público (autenticado pelo token no header), chamado pelo gateway
Route::post('webhooks/asaas', [SubscriptionController::class, 'webhook'])->name('webhooks.asaas');

// Agendador via HTTP (hospedagens sem cron) — público, autenticado pelo token na URL.
// O token gerado pelo Render é base64 e pode conter "/", por isso o `.+`.
Route::get('cron/{token}', CronController::class)->where('token', '.+')->name('cron');

// As rotas de autenticação por sessão vivem em routes/web.php (grupo `web`).

// Broadcasting auth — autentica canais privados do Echo via sessão/cookie.
Route::middleware('auth:sanctum')->post('broadcasting/auth', function (Request $request) {
    return Broadcast::auth($request);
})->name('broadcasting.auth');

Route::middleware(['auth:sanctum', 'verified', 'log.access'])->group(function () {
    Route::get('notifications', [NotificationController::class, 'index'])->name('notifications.index');
    Route::post('notifications/{notification}/read', [NotificationController::class, 'markRead'])->name('notifications.read');
    Route::post('notifications/read-all', [NotificationController::class, 'markAllRead'])->name('notifications.read-all');
    Route::delete('notifications', [NotificationController::class, 'clearAll'])->name('notifications.clear');
    Route::delete('notifications/{notification}', [NotificationController::class, 'destroy'])->name('notifications.destroy');

    // Planos & assinaturas (ASAAS)
    Route::get('plans', [SubscriptionController::class, 'index'])->name('plans.index');
    Route::post('subscriptions', [SubscriptionController::class, 'subscribe'])->name('subscriptions.store');
    Route::post('subscriptions/cancel', [SubscriptionController::class, 'cancel'])->name('subscriptions.cancel');
    // Cartão com renovação automática para a assinatura atual (ou troca do cartão)
    Route::post('subscriptions/card', [SubscriptionController::class, 'card'])->middleware('throttle:6,1')->name('subscriptions.card');
    // Desistir da compra em até 7 dias, com reembolso total (CDC, art. 49)
    Route::post('subscriptions/withdraw', [SubscriptionController::class, 'withdraw'])->name('subscriptions.withdraw');
    // Pro sem pagar: teste de 7 dias e "Indique e ganhe"
    Route::post('subscriptions/trial', [\App\Http\Controllers\Api\FreeProController::class, 'startTrial'])->name('subscriptions.trial');
    Route::get('referrals', [\App\Http\Controllers\Api\FreeProController::class, 'referrals'])->name('referrals.show');

    Route::get('dashboard', [DashboardController::class, 'index'])->name('dashboard.index');
    Route::get('wrapped', \App\Http\Controllers\Api\WrappedController::class)->name('wrapped');
    Route::get('achievements', \App\Http\Controllers\Api\AchievementController::class)->name('achievements');
    Route::get('tower', \App\Http\Controllers\Api\TowerController::class)->name('tower');
    Route::get('my-tasks', [DashboardController::class, 'myTasks'])->name('dashboard.my-tasks');
    Route::get('my-tasks/done', [DashboardController::class, 'myDoneTasks'])->name('dashboard.my-tasks.done');
    // Tela "Hoje" do celular: entregas chegando, aprovações e próximas reuniões
    Route::get('today', \App\Http\Controllers\Api\TodayController::class)->name('today');
    Route::get('calendar', [DashboardController::class, 'calendar'])->name('calendar.index');
    Route::get('users/search', [DashboardController::class, 'searchUsers'])->name('users.search');
    Route::get('search', \App\Http\Controllers\Api\SearchController::class)->name('search');

    // scopeBindings: {task}, {attachment}, {note}, {meeting}, {webhook} e {column}
    // são resolvidos DENTRO do {project} da URL (404 se forem de outro projeto).
    Route::prefix('projects')->name('projects.')->scopeBindings()->group(function () {
        Route::get('/', [ProjectController::class, 'index'])->name('index');
        Route::post('/', [ProjectController::class, 'store'])->name('store');
        Route::get('{project}', [ProjectController::class, 'show'])->name('show');
        Route::put('{project}', [ProjectController::class, 'update'])->name('update');
        Route::delete('{project}', [ProjectController::class, 'destroy'])->name('destroy');
        Route::get('{project}/dashboard', [ProjectController::class, 'dashboard'])->name('dashboard');
        Route::get('{project}/xray', \App\Http\Controllers\Api\GroupXrayController::class)->name('xray');
        // Relatório de contribuição para o professor (Pro)
        Route::post('{project}/report', [\App\Http\Controllers\Api\ContributionReportController::class, 'store'])->middleware('throttle:20,1')->name('report.store');
        Route::get('{project}/report/pdf', [\App\Http\Controllers\Api\ContributionReportController::class, 'pdf'])->middleware('throttle:10,1')->name('report.pdf');
        Route::get('{project}/members', [ProjectController::class, 'members'])->name('members.index');
        Route::post('{project}/members', [ProjectController::class, 'addMember'])->name('members.store');
        Route::delete('{project}/members/{userId}', [ProjectController::class, 'removeMember'])->name('members.destroy');
        Route::delete('{project}/leave', [ProjectController::class, 'leave'])->name('leave');

        // Mural (post-its, formas, setas, listas, seções e traços)
        Route::get('{project}/board', [\App\Http\Controllers\Api\BoardController::class, 'index'])->name('board.index');
        Route::post('{project}/board', [\App\Http\Controllers\Api\BoardController::class, 'store'])->name('board.store');
        Route::post('{project}/board/batch', [\App\Http\Controllers\Api\BoardController::class, 'batch'])->name('board.batch');
        Route::delete('{project}/board', [\App\Http\Controllers\Api\BoardController::class, 'clear'])->name('board.clear');
        Route::patch('{project}/board/{boardItem}', [\App\Http\Controllers\Api\BoardController::class, 'update'])->name('board.update');
        Route::delete('{project}/board/{boardItem}', [\App\Http\Controllers\Api\BoardController::class, 'destroy'])->name('board.destroy');

        // Ensaio da apresentação (bastão e cronômetro)
        Route::get('{project}/rehearsal', [\App\Http\Controllers\Api\RehearsalController::class, 'show'])->name('rehearsal.show');
        Route::put('{project}/rehearsal/plan', [\App\Http\Controllers\Api\RehearsalController::class, 'plan'])->name('rehearsal.plan');
        Route::post('{project}/rehearsal/action', [\App\Http\Controllers\Api\RehearsalController::class, 'action'])->name('rehearsal.action');

        // Votação de ideias (bolhas 3D)
        Route::get('{project}/polls', [\App\Http\Controllers\Api\PollController::class, 'index'])->name('polls.index');
        Route::post('{project}/polls', [\App\Http\Controllers\Api\PollController::class, 'store'])->name('polls.store');
        Route::post('{project}/polls/{poll}/ideas', [\App\Http\Controllers\Api\PollController::class, 'addIdea'])->name('polls.ideas.store');
        Route::delete('{project}/polls/{poll}/ideas/{idea}', [\App\Http\Controllers\Api\PollController::class, 'destroyIdea'])->name('polls.ideas.destroy');
        Route::post('{project}/polls/{poll}/ideas/{idea}/vote', [\App\Http\Controllers\Api\PollController::class, 'vote'])->name('polls.ideas.vote');
        Route::post('{project}/polls/{poll}/close', [\App\Http\Controllers\Api\PollController::class, 'close'])->name('polls.close');
        Route::delete('{project}/polls/{poll}', [\App\Http\Controllers\Api\PollController::class, 'destroy'])->name('polls.destroy');

        // Conversa do grupo (mensagens ao vivo, podem citar uma tarefa)
        Route::get('{project}/messages', [\App\Http\Controllers\Api\ProjectMessageController::class, 'index'])->name('messages.index');
        Route::post('{project}/messages', [\App\Http\Controllers\Api\ProjectMessageController::class, 'store'])->middleware('throttle:30,1')->name('messages.store');

        // Colunas do Kanban (configuráveis por projeto)
        Route::get('{project}/columns', [ProjectColumnController::class, 'index'])->name('columns.index');
        Route::post('{project}/columns', [ProjectColumnController::class, 'store'])->name('columns.store');
        Route::post('{project}/columns/reorder', [ProjectColumnController::class, 'reorder'])->name('columns.reorder');
        Route::put('{project}/columns/{column}', [ProjectColumnController::class, 'update'])->name('columns.update');
        Route::delete('{project}/columns/{column}', [ProjectColumnController::class, 'destroy'])->name('columns.destroy');

        Route::get('{project}/tasks', [TaskController::class, 'index'])->name('tasks.index');
        Route::post('{project}/tasks', [TaskController::class, 'store'])->name('tasks.store');
        Route::get('{project}/tasks/{task}', [TaskController::class, 'show'])->name('tasks.show');
        Route::put('{project}/tasks/{task}', [TaskController::class, 'update'])->name('tasks.update');
        Route::delete('{project}/tasks/{task}', [TaskController::class, 'destroy'])->name('tasks.destroy');
        Route::post('{project}/tasks/{task}/nudge', \App\Http\Controllers\Api\TaskNudgeController::class)->name('tasks.nudge');
        Route::post('{project}/tasks/reorder', [TaskController::class, 'reorder'])->name('tasks.reorder');

        // IA — gerar plano de trabalho a partir do enunciado
        Route::post('{project}/ai/generate-plan', [AiPlanController::class, 'generate'])
            ->middleware('throttle:10,1')->name('ai.generate');
        Route::post('{project}/ai/apply-plan', [AiPlanController::class, 'apply'])->name('ai.apply');
        Route::post('{project}/tasks/{task}/comments', [TaskCommentController::class, 'store'])->name('tasks.comments.store');
        Route::post('{project}/tasks/{task}/comments/delivered', [TaskCommentController::class, 'markDelivered'])->name('tasks.comments.delivered');
        Route::post('{project}/tasks/{task}/comments/read', [TaskCommentController::class, 'markRead'])->name('tasks.comments.read');
        Route::post('{project}/tasks/{task}/time', [TaskTimeLogController::class, 'store'])->name('tasks.time.store');
        Route::post('{project}/tasks/{task}/submit-approval', [TaskController::class, 'submitApproval'])->name('tasks.approval.submit');
        Route::post('{project}/tasks/{task}/approve', [TaskController::class, 'approveTask'])->name('tasks.approval.approve');
        Route::post('{project}/tasks/{task}/reject', [TaskController::class, 'rejectTask'])->name('tasks.approval.reject');
        Route::post('{project}/tasks/{task}/checklists', [TaskChecklistController::class, 'store'])->name('tasks.checklists.store');
        Route::put('{project}/tasks/{task}/checklists/{checklistId}', [TaskChecklistController::class, 'update'])->name('tasks.checklists.update');
        Route::delete('{project}/tasks/{task}/checklists/{checklistId}', [TaskChecklistController::class, 'destroy'])->name('tasks.checklists.destroy');

        Route::post('{project}/invite', [InviteController::class, 'generate'])->name('invite.generate');
        Route::post('{project}/invitations', [ProjectInvitationController::class, 'store'])->name('invitations.store');

        Route::get('{project}/attachments', [AttachmentController::class, 'index'])->name('attachments.index');
        Route::post('{project}/attachments', [AttachmentController::class, 'store'])->name('attachments.store');
        // Arquivos grandes (Business): link assinado → envio direto ao storage → confirmação
        Route::post('{project}/attachments/upload-url', [AttachmentController::class, 'uploadUrl'])->middleware('throttle:30,1')->name('attachments.upload-url');
        Route::post('{project}/attachments/complete', [AttachmentController::class, 'completeUpload'])->middleware('throttle:30,1')->name('attachments.complete');
        Route::get('{project}/attachments/{attachment}/view', [AttachmentController::class, 'view'])->name('attachments.view');
        Route::get('{project}/attachments/{attachment}/download', [AttachmentController::class, 'download'])->name('attachments.download');
        Route::delete('{project}/attachments/{attachment}', [AttachmentController::class, 'destroy'])->name('attachments.destroy');

        // Meetings
        Route::get('{project}/meetings', [MeetingController::class, 'index'])->name('meetings.index');
        Route::post('{project}/meetings', [MeetingController::class, 'store'])->name('meetings.store');
        Route::put('{project}/meetings/{meeting}', [MeetingController::class, 'update'])->name('meetings.update');
        Route::delete('{project}/meetings/{meeting}', [MeetingController::class, 'destroy'])->name('meetings.destroy');

        // Notes
        Route::get('{project}/notes', [NoteController::class, 'index'])->name('notes.index');
        Route::post('{project}/notes', [NoteController::class, 'store'])->name('notes.store');
        Route::put('{project}/notes/{note}', [NoteController::class, 'update'])->name('notes.update');
        Route::delete('{project}/notes/{note}', [NoteController::class, 'destroy'])->name('notes.destroy');

        // Webhooks
        Route::get('{project}/webhooks', [WebhookController::class, 'index'])->name('webhooks.index');
        Route::post('{project}/webhooks', [WebhookController::class, 'store'])->name('webhooks.store');
        Route::put('{project}/webhooks/{webhook}', [WebhookController::class, 'update'])->name('webhooks.update');
        Route::delete('{project}/webhooks/{webhook}', [WebhookController::class, 'destroy'])->name('webhooks.destroy');
        Route::post('{project}/webhooks/{webhook}/test', [WebhookController::class, 'test'])->name('webhooks.test');
    });

    Route::post('invite/{token}/accept', [InviteController::class, 'accept'])->name('invite.accept');

    Route::get('invitations/pending', [ProjectInvitationController::class, 'pending'])->name('invitations.pending');
    Route::post('invitations/{invitation}/respond', [ProjectInvitationController::class, 'respond'])->name('invitations.respond');

    // Organização (Business): painel da empresa, pessoas, convites e pagamentos
    Route::prefix('organization')->name('organization.')->group(function () {
        Route::get('/', [OrganizationController::class, 'show'])->name('show');
        Route::post('/', [OrganizationController::class, 'store'])->name('store');
        Route::patch('/', [OrganizationController::class, 'update'])->name('update');
        Route::get('members', [OrganizationController::class, 'members'])->name('members');
        Route::patch('members/{member}', [OrganizationController::class, 'updateMember'])->name('members.update');
        Route::delete('members/{member}', [OrganizationController::class, 'removeMember'])->name('members.destroy');
        Route::post('leave', [OrganizationController::class, 'leave'])->name('leave');
        Route::post('transfer', [OrganizationController::class, 'transfer'])->middleware('throttle:10,1')->name('transfer');
        Route::post('invite-link', [OrganizationController::class, 'createInviteLink'])->name('invite-link.store');
        Route::delete('invite-link', [OrganizationController::class, 'deleteInviteLink'])->name('invite-link.destroy');
        Route::get('projects', [OrganizationController::class, 'projects'])->name('projects');
        Route::post('projects/{project}/join', [OrganizationController::class, 'joinProject'])->name('projects.join');
        Route::get('payments', [OrganizationController::class, 'payments'])->name('payments');
        Route::get('audit', [OrganizationController::class, 'audit'])->name('audit');
        Route::get('export/{type}', OrganizationExportController::class)->middleware('throttle:10,1')->name('export');
        Route::get('invitations', [OrganizationInvitationController::class, 'index'])->name('invitations.index');
        Route::post('invitations', [OrganizationInvitationController::class, 'store'])->middleware('throttle:20,1')->name('invitations.store');
        Route::post('invitations/{invitation}/resend', [OrganizationInvitationController::class, 'resend'])->middleware('throttle:20,1')->name('invitations.resend');
        Route::delete('invitations/{invitation}', [OrganizationInvitationController::class, 'destroy'])->name('invitations.destroy');
    });
    Route::post('org-invite/{token}/accept', [OrganizationInvitationController::class, 'accept'])->name('org-invite.accept');
    Route::post('org-invite/{token}/decline', [OrganizationInvitationController::class, 'decline'])->name('org-invite.decline');
});
