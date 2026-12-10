// Routes du module Approvisionnement & Stocks (Blocs A0 à A5).
// Gardien : P1 — chaque domaine ajoute ses routes dans son bloc réservé.
// Les droits (meta.droit) sont définis dans utils/droits.js, partagés avec le menu et les boutons.

export function approRoutes(v) {
  return [
    // === P1 : Référentiels & Inventaires ===
    { path: '/appro/articles', name: 'appro-articles', component: v('appro/referentiels/ArticlesListe'), meta: { droit: 'appro.articles.consulter' } },
    { path: '/appro/fournisseurs', name: 'appro-fournisseurs', component: v('appro/referentiels/FournisseursListe'), meta: { droit: 'appro.fournisseurs.consulter' } },
    { path: '/appro/tarifs', name: 'appro-tarifs', component: v('appro/referentiels/TarifsFournisseur'), meta: { droit: 'appro.fournisseurs.consulter' } },
    { path: '/appro/entrepots', name: 'appro-entrepots', component: v('appro/referentiels/EntrepotsListe'), meta: { droit: 'appro.entrepots.consulter' } },
    { path: '/appro/politique', name: 'appro-politique', component: v('appro/referentiels/PolitiqueAppro'), meta: { droit: 'appro.politique.consulter' } },
    { path: '/appro/inventaires', name: 'appro-inventaires', component: v('appro/inventaires/InventairesListe'), meta: { droit: 'appro.inventaires.consulter' } },
    { path: '/appro/inventaires/:id(\\d+)', name: 'appro-inventaire-fiche', component: v('appro/inventaires/InventaireFiche'), props: true, meta: { droit: 'appro.inventaires.consulter' } },

    // === P2 : Demandes d'achat & Immobilisations ===
    { path: '/appro/demandes', name: 'appro-demandes', component: v('appro/demandes/DemandesListe'), meta: { droit: 'appro.demandes.consulter' } },
    { path: '/appro/demandes/nouvelle', name: 'appro-demande-nouvelle', component: v('appro/demandes/DemandeNouvelle'), meta: { droit: 'appro.demandes.creer' } },
    { path: '/appro/demandes/:id(\\d+)', name: 'appro-demande-fiche', component: v('appro/demandes/DemandeFiche'), props: true, meta: { droit: 'appro.demandes.consulter' } },

    // === P3 : Consultations, Comparateur & Paiements ===
    { path: '/appro/consultations', name: 'appro-consultations', component: v('appro/consultations/ConsultationsListe'), meta: { droit: 'appro.consultations.consulter' } },
    { path: '/appro/consultations/:id(\\d+)', name: 'appro-consultation-fiche', component: v('appro/consultations/ConsultationFiche'), props: true, meta: { droit: 'appro.consultations.consulter' } },

    // === P4 : Commandes, Réceptions & Retours ===
    { path: '/appro/commandes', name: 'appro-commandes', component: v('appro/commandes/CommandesListe'), meta: { droit: 'appro.commandes.consulter' } },
    { path: '/appro/commandes/:id(\\d+)', name: 'appro-commande-fiche', component: v('appro/commandes/CommandeFiche'), props: true, meta: { droit: 'appro.commandes.consulter' } },

    // === P5 : Stocks, Factures & Avoirs ===
    { path: '/appro/stocks', name: 'appro-stocks', component: v('appro/stocks/StockEtat'), meta: { droit: 'appro.stocks.consulter' } },
  ]
}
