<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Tarifs — EduVac Pro</title>
<style>
body{font-family:Inter,system-ui,sans-serif;margin:0;background:#f5f7fb;color:#172033}.wrap{max-width:1120px;margin:auto;padding:38px 22px}.top{display:flex;justify-content:space-between;align-items:center;gap:20px}.top a,.cta{background:#1d4ed8;color:white;padding:11px 16px;border-radius:9px;text-decoration:none;font-weight:700}.intro{text-align:center;margin:55px auto 35px;max-width:720px}.intro h1{font-size:clamp(2rem,5vw,3.6rem);letter-spacing:-.04em;margin:0}.intro p,.desc{color:#657187;line-height:1.6}.plans{display:grid;grid-template-columns:repeat(auto-fit,minmax(235px,1fr));gap:18px}.plan{background:white;border:1px solid #e0e6f0;border-radius:16px;padding:25px;display:flex;flex-direction:column}.plan.featured{border:2px solid #2563eb}.plan h2{margin:0}.price{font-size:2rem;font-weight:800;margin:20px 0}.price small{font-size:.9rem;font-weight:500;color:#64748b}.plan ul{padding-left:19px;line-height:1.8;flex:1}.cta{display:block;text-align:center;margin-top:18px}.foot{text-align:center;color:#667085;margin-top:30px}
</style></head><body><main class="wrap">
<header class="top"><strong>EduVac Pro</strong><a href="{{ route('register') }}">Créer un compte école</a></header>
<section class="intro"><h1>Un recrutement accessible aux écoles sénégalaises.</h1><p>Les établissements financent le service. L'inscription et l'utilisation par les enseignants restent gratuites. Commencez par Découverte, puis évoluez selon votre volume de recrutement.</p></section>
<section class="plans">
@foreach($plans as $key => $plan)
<article class="plan {{ $key === 'pro' ? 'featured' : '' }}"><h2>{{ $plan['name'] }}</h2><p class="desc">{{ $plan['description'] }}</p>
<div class="price">{{ number_format($plan['price'], 0, ',', ' ') }} <small>FCFA / mois</small></div>
<ul>@foreach($plan['features'] as $feature)<li>{{ $feature }}</li>@endforeach</ul>
<a class="cta" href="{{ route('register') }}">Créer mon compte école</a></article>
@endforeach
</section>
<p class="foot">Essai de 30 jours pour les établissements éligibles. Formule annuelle : 10 mensualités facturées pour 12 mois de service (offre pilote, à confirmer). Aucun frais ni commission sur le salaire des enseignants. Les limites affichées seront appliquées dans les workflows de publication.</p>
</main></body></html>