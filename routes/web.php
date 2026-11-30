<?php

use App\Http\Controllers\Admin\VerificationController;
use App\Http\Controllers\ApplicationController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\ConversationController;
use App\Http\Controllers\InterviewController;
use App\Http\Controllers\MissionController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\PricingController;
use App\Http\Controllers\SchoolJobOfferController;
use App\Http\Controllers\TeacherDirectoryController;
use App\Http\Controllers\TeacherDocumentController;
use App\Http\Controllers\TeacherJobOfferController;
use App\Http\Controllers\TeacherMatchingController;
use App\Http\Controllers\TeacherProfileController;
use Illuminate\Support\Facades\Route;

Route::view('/', 'welcome')->name('home');
Route::get('/tarifs', [PricingController::class, 'index'])->name('pricing.index');
Route::get('/dashboard', DashboardController::class)->middleware(['auth', 'verified'])->name('dashboard');

Route::middleware(['auth', 'verified'])->prefix('messages')->name('messages.')->group(function (): void {
    Route::get('/', [ConversationController::class, 'index'])->name('index');
    Route::post('/application/{application}/start', [ConversationController::class, 'start'])->middleware('throttle:10,1')->name('start');
    Route::get('/{conversation}', [ConversationController::class, 'show'])->name('show');
    Route::post('/{conversation}', [ConversationController::class, 'store'])->middleware('throttle:30,1')->name('store');
});

Route::middleware(['auth', 'verified'])->prefix('notifications')->name('notifications.')->group(function (): void {
    Route::get('/', [NotificationController::class, 'index'])->name('index');
    Route::patch('/{notification}/read', [NotificationController::class, 'markRead'])->name('read');
    Route::patch('/read-all', [NotificationController::class, 'markAllRead'])->name('read-all');
});

Route::middleware(['auth', 'verified', 'role:teacher'])->group(function (): void {
    Route::get('/mon-profil', [TeacherProfileController::class, 'edit'])->name('teacher-profile.edit');
    Route::put('/mon-profil', [TeacherProfileController::class, 'update'])->name('teacher-profile.update');
    Route::post('/mes-documents', [TeacherDocumentController::class, 'store'])->name('teacher-documents.store');
    Route::get('/offres', [TeacherJobOfferController::class, 'index'])->name('teacher-offers.index');
    Route::get('/offres/{offer}', [TeacherJobOfferController::class, 'show'])->name('teacher-offers.show');
    Route::get('/mes-candidatures', [ApplicationController::class, 'index'])->name('applications.index');
    Route::post('/offres/{offer}/candidater', [ApplicationController::class, 'store'])->name('applications.store');
    Route::patch('/mes-candidatures/{application}/retirer', [ApplicationController::class, 'withdraw'])->name('applications.withdraw');
    Route::patch('/mes-entretiens/{interview}/repondre', [InterviewController::class, 'respond'])->name('teacher-interviews.respond');
    Route::patch('/mes-missions/{mission}/repondre', [MissionController::class, 'respond'])->name('teacher-missions.respond');
});

Route::middleware(['auth', 'verified', 'role:school_manager|school_recruiter|platform_admin'])->group(function (): void {
    Route::get('/etablissement/abonnement', [PricingController::class, 'subscription'])->middleware('role:school_manager|school_recruiter')->name('school-subscription');
    Route::post('/etablissement/abonnement/demande', [PricingController::class, 'requestPlan'])->middleware('throttle:5,1')->middleware('role:school_manager|school_recruiter')->name('school-subscription.request');
    Route::get('/etablissement/offres', [SchoolJobOfferController::class, 'index'])->name('school-offers.index');
    Route::get('/etablissement/offres/creer', [SchoolJobOfferController::class, 'create'])->name('school-offers.create');
    Route::post('/etablissement/offres', [SchoolJobOfferController::class, 'store'])->name('school-offers.store');
    Route::get('/etablissement/offres/{offer}/modifier', [SchoolJobOfferController::class, 'edit'])->name('school-offers.edit');
    Route::put('/etablissement/offres/{offer}', [SchoolJobOfferController::class, 'update'])->name('school-offers.update');
    Route::patch('/etablissement/offres/{offer}/publier', [SchoolJobOfferController::class, 'publish'])->name('school-offers.publish');
    Route::patch('/etablissement/offres/{offer}/cloturer', [SchoolJobOfferController::class, 'close'])->name('school-offers.close');
    Route::get('/etablissement/offres/{offer}/matching', [TeacherMatchingController::class, 'index'])->name('school-offers.matching');
    Route::get('/etablissement/enseignants', [TeacherDirectoryController::class, 'index'])->name('school-teachers.index');
    Route::get('/etablissement/candidatures', [ApplicationController::class, 'index'])->name('school-applications.index');
    Route::patch('/etablissement/candidatures/{application}/statut', [ApplicationController::class, 'updateStatus'])->name('school-applications.status');
    Route::post('/etablissement/candidatures/{application}/entretiens', [InterviewController::class, 'store'])->name('school-interviews.store');
    Route::patch('/etablissement/entretiens/{interview}/annuler', [InterviewController::class, 'cancel'])->name('school-interviews.cancel');
    Route::post('/etablissement/candidatures/{application}/mission', [MissionController::class, 'store'])->name('school-missions.store');
});

Route::get('/documents/{document}/download', [TeacherDocumentController::class, 'download'])
    ->middleware(['auth', 'verified', 'can:view,document'])->name('teacher-documents.download');

Route::middleware(['auth', 'verified'])->prefix('admin')->name('admin.')->group(function (): void {
    Route::patch('/ecoles/{school}/verification', [VerificationController::class, 'updateSchool'])->middleware('can:verify,school')->name('schools.verification');
    Route::patch('/enseignants/{profile}/verification', [VerificationController::class, 'updateTeacher'])->middleware('can:verify,profile')->name('teachers.verification');
});

require __DIR__.'/auth.php';
