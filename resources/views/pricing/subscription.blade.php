<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Abonnement — EduVac Pro</title>
<style>body{font-family:system-ui;background:#f5f7fb;color:#172033;margin:0}.wrap{max-width:900px;margin:auto;padding:36px 20px}.card{background:white;border:1px solid #e1e7f0;border-radius:14px;padding:24px;margin:18px 0}.muted{color:#64748b}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:15px}label{display:block;margin:12px 0 6px}select,textarea{width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:8px}button,a{background:#1d4ed8;color:white;padding:11px 15px;border:0;border-radius:8px;text-decoration:none;font-weight:700;cursor:pointer}.success{background:#dcfce7;padding:12px;border-radius:8px}</style></head><body><main class="wrap"><a href="{{ route('dashboard') }}">← Tableau de bord</a><h1>Abonnement de {{ $school->name }}</h1>
@if(session('status'))<p class="success">{{ session('status') }}</p>@endif
<div class="card"><h2>Situation actuelle</h2>
@if($subscription)<p>Formule : <strong>{{ $plans[$subscription->plan]['name'] ?? $subscription->plan }}</strong></p><p>Tarif enregistré : {{ number_format($subscription->price_fcfa,0,',',' ') }} FCFA/mois</p><p>Statut : {{ $subscription->status }} @if($subscription->ends_at) · échéance {{ $subscription->ends_at->format('d/m/Y') }}@endif</p>
@else<p class="muted">Aucun abonnement n’est encore enregistré. Votre établissement bénéficie du parcours de découverte pendant la mise en place du service.</p>@endif
@if($latestRequest && $latestRequest->status === 'pending')<p>Demande en cours : <strong>{{ $plans[$latestRequest->plan]['name'] }}</strong> — validation manuelle en attente.</p>@endif
</div>
<div class="grid">@foreach($plans as $key=>$plan)<section class="card"><h2>{{ $plan['name'] }}</h2><p>{{ number_format($plan['price'],0,',',' ') }} FCFA / mois</p><p class="muted">{{ $plan['description'] }}</p></section>@endforeach</div>
<div class="card"><h2>Demander une formule</h2><p class="muted">La demande ne déclenche aucun prélèvement et n’active pas automatiquement un abonnement. Le paiement en ligne sera connecté après le choix du prestataire.</p>
<form method="POST" action="{{ route('school-subscription.request') }}">@csrf
<label for="plan">Formule</label><select name="plan" id="plan" required>@foreach($plans as $key=>$plan)<option value="{{ $key }}">{{ $plan['name'] }} — {{ number_format($plan['price'],0,',',' ') }} FCFA/mois</option>@endforeach</select>
<label for="billing_period">Période souhaitée</label><select name="billing_period" id="billing_period"><option value="monthly">Mensuelle</option><option value="annual">Annuelle (conditions à confirmer)</option></select>
<label for="message">Message (facultatif)</label><textarea name="message" id="message" rows="3" maxlength="1000"></textarea><p><button type="submit">Envoyer ma demande</button></p></form></div></main></body></html>
