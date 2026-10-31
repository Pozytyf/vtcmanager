# Roadmap

- [x] Envoyer tout le projet (code + config) vers https://github.com/Pozytyf/vtc-manager avec un jeton d'accès fine-grained

## Mission audit & validation (doc MISSION_AUDIT_CORRECTIONS_ET_VALIDATION)
- [ ] P1 Secrets / .env / .gitignore / .env.example / erreur explicite si variable manquante
- [ ] P2 Sync hors ligne (useOfflineCache) : contrôle {error}, isolation userId, tests
- [ ] P3 Clôture shift : contrôle erreurs, anti double-clic, idempotence (RPC atomique = validation requise)
- [ ] P4 Rôles : protection des routes admin, vérif RLS (migration = validation requise)
- [ ] P5 Alertes : seuils réels + push_enabled respecté, tests
- [ ] P6 Cache PWA : ne plus mettre en cache les réponses privées, purge à la déconnexion
- [ ] P7 CSV : neutralisation des formules, tests
- [ ] P8 Auth : navigation pendant le rendu
- [ ] P9 Cohérence schéma / dépendances / devise-SIRET (rapport, validation métier)
- [ ] P10 Typage lié aux corrections
- [ ] Rapport final
