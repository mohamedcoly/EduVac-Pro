<?php

return [
    'currency' => 'FCFA',
    'trial_days' => 30,
    // Hypothèse commerciale à valider auprès des écoles pilotes.
    'annual_billed_months' => 10, // 2 mois offerts sur un engagement annuel.
    'plans' => [
        'discovery' => [
            'name' => 'Découverte',
            'price' => 0,
            'description' => 'Pour tester EduVac Pro et lancer un premier recrutement.',
            'limits' => ['active_offers' => 1, 'team_members' => 1],
            'features' => ['1 offre active à la fois', 'Suivi des candidatures', 'Enseignants gratuits'],
        ],
        'essential' => [
            'name' => 'École Essentielle',
            'price' => 7500,
            'description' => 'Pour les établissements qui recrutent régulièrement.',
            'limits' => ['active_offers' => 3, 'team_members' => 2],
            'features' => ['Jusqu’à 3 offres actives', 'Gestion des candidatures', 'Matching des enseignants', '2 membres établissement'],
        ],
        'pro' => [
            'name' => 'École Pro',
            'price' => 15000,
            'description' => 'Pour structurer et accélérer plusieurs recrutements.',
            'limits' => ['active_offers' => 10, 'team_members' => 5],
            'features' => ['Jusqu’à 10 offres actives', 'Outils avancés de recrutement', 'Suivi des entretiens et missions', '5 membres établissement'],
        ],
        'network' => [
            'name' => 'Groupe scolaire',
            'price' => 30000,
            'description' => 'Pour les groupes et réseaux d’établissements.',
            'limits' => ['active_offers' => null, 'team_members' => null],
            'features' => ['Offres actives sans plafond défini', 'Accompagnement multi-établissements', 'Centralisation des recrutements', 'Équipe élargie'],
        ],
    ],
];
