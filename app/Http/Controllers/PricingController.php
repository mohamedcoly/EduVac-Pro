<?php

namespace App\Http\Controllers;

use App\Models\School;
use App\Models\SubscriptionPlanRequest;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\View\View;

class PricingController extends Controller
{
    public function index(): View
    {
        return view('pricing.index', ['plans' => config('pricing.plans')]);
    }

    public function subscription(Request $request): View
    {
        $school = School::visibleTo($request->user())->with(['subscriptions' => fn ($q) => $q->latest()])->firstOrFail();
        $latestRequest = $school->planRequests()->latest()->first();

        return view('pricing.subscription', [
            'school' => $school,
            'subscription' => $school->subscriptions()->latest()->first(),
            'latestRequest' => $latestRequest,
            'plans' => config('pricing.plans'),
        ]);
    }

    public function requestPlan(Request $request): RedirectResponse
    {
        $data = $request->validate([
            'plan' => ['required', 'string', 'in:discovery,essential,pro,network'],
            'billing_period' => ['required', 'in:monthly,annual'],
            'message' => ['nullable', 'string', 'max:1000'],
        ]);

        $school = School::visibleTo($request->user())->firstOrFail();
        abort_unless($school->members()->where('user_id', $request->user()->id)->whereIn('role', ['owner', 'manager'])->exists(), 403);

        $plan = config('pricing.plans.'.$data['plan']);
        SubscriptionPlanRequest::create([
            'school_id' => $school->id,
            'requested_by' => $request->user()->id,
            'plan' => $data['plan'],
            'price_fcfa' => $data['billing_period'] === 'annual'\n                ? $plan['price'] * config('pricing.annual_billed_months', 10)\n                : $plan['price'],
            'billing_period' => $data['billing_period'],
            'status' => 'pending',
            'message' => $data['message'] ?? null,
        ]);

        return redirect()->route('school-subscription')->with('status', 'Votre demande de formule a été enregistrée. EduVac Pro vous contactera pour confirmer le règlement et l’activation.');
    }
}
