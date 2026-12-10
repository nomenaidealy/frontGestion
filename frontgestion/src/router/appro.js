// Routes du module Approvisionnement & Stocks (Blocs A0 à A5).
// Gardien : P1 — chaque domaine ajoute ses routes dans son bloc réservé.
// Les droits (meta.droit) sont définis dans utils/droits.js, partagés avec le menu et les boutons.

export function approRoutes(v) {
  return [
    // === P1 : Référentiels & Inventaires ===
    // Catalogue séparé par type d'article ; même écran, paramétré par le type
    { path: '/appro/articles', redirect: '/appro/produits' },
    { path: '/appro/produits', name: 'appro-produits', component: v('appro/referentiels/ArticlesListe'), props: { type: 'PRODUIT' }, meta: { droit: 'appro.articles.consulter' } },
    { path: '/appro/services', name: 'appro-services', component: v('appro/referentiels/ArticlesListe'), props: { type: 'SERVICE' }, meta: { droit: 'appro.articles.consulter' } },
    // Provisoire, en attendant l'écran dédié aux immobilisations
    { path: '/appro/catalogue-immobilisations', name: 'appro-catalogue-immobilisations', component: v('appro/referentiels/ArticlesListe'), props: { type: 'IMMOBILISATION' }, meta: { droit: 'appro.articles.consulter' } },
    { path: '/appro/fournisseurs', name: 'appro-fournisseurs', component: v('appro/referentiels/FournisseursListe'), meta: { droit: 'appro.fournisseurs.consulter' } },
    { path: '/appro/tarifs', name: 'appro-tarifs', component: v('appro/referentiels/TarifsFournisseur'), meta: { droit: 'appro.tarifs.consulter' } },
    { path: '/appro/entrepots', name: 'appro-entrepots', component: v('appro/referentiels/EntrepotsListe'), meta: { droit: 'appro.entrepots.consulter' } },
    { path: '/appro/politique', name: 'appro-politique', component: v('appro/referentiels/PolitiqueAppro'), meta: { droit: 'appro.politique.consulter' } },
    { path: '/appro/inventaires', name: 'appro-inventaires', component: v('appro/inventaires/InventairesListe'), meta: { droit: 'appro.inventaires.consulter' } },
    { path: '/appro/inventaires/:id(\\d+)', name: 'appro-inventaire-fiche', component: v('appro/inventaires/InventaireFiche'), props: true, meta: { droit: 'appro.inventaires.consulter' } },

    // === P2 : Demandes d'achat & Immobilisations ===
    { path: '/appro/demandes', name: 'appro-demandes', component: v('appro/demandes/DemandesListe'), meta: { droit: 'appro.demandes.consulter' } },
    { path: '/appro/demandes/nouvelle', name: 'appro-demande-nouvelle', component: v('appro/demandes/DemandeNouvelle'), meta: { droit: 'appro.demandes.creer' } },
    { path: '/appro/demandes/:id(\\d+)', name: 'appro-demande-fiche', component: v('appro/demandes/DemandeFiche'), props: true, meta: { droit: 'appro.demandes.consulter' } },
    { path: '/appro/immobilisations', name: 'appro-immobilisations', component: v('appro/immobilisations/ImmobilisationsListe'), meta: { droit: 'appro.immobilisations.consulter' } },
    { path: '/appro/immobilisations/:id(\\d+)', name: 'appro-immobilisation-fiche', component: v('appro/immobilisations/ImmobilisationFiche'), props: true, meta: { droit: 'appro.immobilisations.consulter' } },

    // === P3 : Consultations, Comparateur & Paiements ===
    { path: '/appro/consultations', name: 'appro-consultations', component: v('appro/consultations/ConsultationsListe'), meta: { droit: 'appro.consultations.consulter' } },
    { path: '/appro/consultations/:id(\\d+)', name: 'appro-consultation-fiche', component: v('appro/consultations/ConsultationFiche'), props: true, meta: { droit: 'appro.consultations.consulter' } },
    { path: '/appro/consultations/:id(\\d+)/comparateur', name: 'appro-consultation-comparateur', component: v('appro/consultations/ComparateurConsultation'), props: true, meta: { droit: 'appro.consultations.consulter' } },
    { path: '/appro/paiements', name: 'appro-paiements', component: v('appro/paiements/PaiementsListe'), meta: { droit: 'appro.paiements.consulter' } },

    // === P4 : Commandes, Réceptions & Retours ===
    { path: '/appro/commandes', name: 'appro-commandes', component: v('appro/commandes/CommandesListe'), meta: { droit: 'appro.commandes.consulter' } },
    { path: '/appro/commandes/:id(\\d+)', name: 'appro-commande-fiche', component: v('appro/commandes/CommandeFiche'), props: true, meta: { droit: 'appro.commandes.consulter' } },
    { path: '/appro/receptions', name: 'appro-receptions', component: v('appro/receptions/ReceptionsListe'), meta: { droit: 'appro.receptions.consulter' } },
    { path: '/appro/receptions/nouvelle', name: 'appro-reception-nouvelle', component: v('appro/receptions/ReceptionForm'), meta: { droit: 'appro.receptions.ouvrir' } },
    { path: '/appro/receptions/:id(\\d+)/modifier', name: 'appro-reception-modifier', component: v('appro/receptions/ReceptionForm'), props: true, meta: { droit: 'appro.receptions.ouvrir' } },
    { path: '/appro/receptions/:id(\\d+)', name: 'appro-reception-fiche', component: v('appro/receptions/ReceptionFiche'), props: true, meta: { droit: 'appro.receptions.ouvrir' } },
    { path: '/appro/retours', name: 'appro-retours', component: v('appro/retours/RetoursListe'), meta: { droit: 'appro.retours.consulter' } },
    { path: '/appro/retours/nouveau', name: 'appro-retour-nouveau', component: v('appro/retours/RetourForm'), meta: { droit: 'appro.retours.gerer' } },
    { path: '/appro/retours/:id(\\d+)', name: 'appro-retour-fiche', component: v('appro/retours/RetourFiche'), props: true, meta: { droit: 'appro.retours.consulter' } },
    { path: '/appro/reclamations', name: 'appro-reclamations', component: v('appro/retours/ReclamationsListe'), meta: { droit: 'appro.reclamations.consulter' } },

    // === P5 : Stocks, Factures & Avoirs ===
    { path: '/appro/factures', name: 'appro-factures', component: v('appro/factures/FacturesListe'), meta: { droit: 'appro.factures.consulter' } },
    { path: '/appro/factures/:id(\\d+)', name: 'appro-facture-fiche', component: v('appro/factures/FactureFiche'), props: true, meta: { droit: 'appro.factures.consulter' } },
    { path: '/appro/avoirs', name: 'appro-avoirs', component: v('appro/factures/AvoirsListe'), meta: { droit: 'appro.avoirs.consulter' } },
    { path: '/appro/services-achetes', name: 'appro-services-achetes', component: v('appro/services/ServicesAchetes'), meta: { droit: 'appro.servicesAchetes.consulter' } },
    { path: '/appro/stocks', name: 'appro-stocks', component: v('appro/stocks/StockEtat'), meta: { droit: 'appro.stocks.consulter' } },
  ]
}
