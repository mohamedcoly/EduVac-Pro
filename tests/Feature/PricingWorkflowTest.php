<?php

namespace Tests\Feature;

use App\Models\School;
use App\Models\SchoolMember;
use App\Models\SubscriptionPlanRequest;
use App\Models\User;
use Database\Seeders\RoleSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Str;
use Tests\TestCase;

class PricingWorkflowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seed(RoleSeeder::class);
    }

    public function test_public_pricing_page_displays_the_four_configured_plans(): void
    {
        $this->get(route('pricing.index'))
            ->assertOk()
            ->assertSee('Découverte')
            ->assertSee('7 500')
            ->assertSee('15 000')
            ->assertSee('30 000');
    }

    public function test_school_owner_can_submit_a_plan_request_without_activating_paid_plan(): void
    {
        $user = User::create([
            'name' => 'School Owner',
            'email' => Str::uuid().'@example.test',
            'password' => 'Strong-password-123',
            'email_verified_at' => now(),
        ]);
        $user->assignRole('school_manager');

        $school = School::create([
            'name' => 'École de test',
            'slug' => 'school-'.Str::uuid(),
            'verification_status' => 'verified',
        ]);
        SchoolMember::create(['school_id' => $school->id, 'user_id' => $user->id, 'role' => 'owner']);

        $this->actingAs($user)->post(route('school-subscription.request'), [
            'plan' => 'pro',
            'billing_period' => 'monthly',
            'message' => 'Demande de renseignements.',
        ])->assertRedirect(route('school-subscription'));

        $this->assertDatabaseHas('subscription_plan_requests', [
            'school_id' => $school->id,
            'plan' => 'pro',
            'price_fcfa' => 15000,
            'status' => 'pending',
        ]);
        $this->assertDatabaseMissing('school_subscriptions', [
            'school_id' => $school->id,
            'plan' => 'pro',
            'status' => 'active',
        ]);
    }
}
