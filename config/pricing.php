<?php

return [
    'currency' => 'FCFA',
    'plans' => [
        'discovery' => [
            'name' => 'Découverte',
            'price' => 0,
            'description' => 'Pour découvrir EduVac Pro et démarrer ses premiers recrutements.',
            'features' => ['Accès à la plateforme de recrutement', 'Profil établissement vérifié', 'Enseignants gratuits'],
        ],
        'essential' => [
            'name' => 'École Essentielle',
            'price' => 7500,
            'description' => 'Pour les établissements qui recrutent régulièrement.',
            'features' => ['Outils de publication et suivi des offres', 'Gestion des candidatures', 'Matching des enseignants'],
        ],
        'pro' => [
            'name' => 'École Pro',
            'price' => 15000,
            'description' => 'Pour structurer et accélérer le recrutement scolaire.',
            'features' => ['Toutes les fonctionnalités Essentielle', 'Gestion avancée des recrutements', 'Suivi des entretiens et missions'],
        ],
        'network' => [
            'name' => 'Groupe scolaire',
            'price' => 30000,
            'description' => 'Pour les groupes et réseaux d’établissements.',
            'features' => ['Accompagnement multi-établissements', 'Centralisation des recrutements', 'Conditions adaptées aux groupes'],
        ],
    ],
    'trial_days' => 30,
];
