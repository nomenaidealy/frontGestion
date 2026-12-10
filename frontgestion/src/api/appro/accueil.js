// Compteurs « à faire » du module Approvisionnement sur l'accueil (P1, sprint 3).
import { http } from '../http'

export const approAccueilApi = {
  compteurs: () => http.get('/api/appro/accueil/compteurs'),
  // Objets que l'utilisateur peut valider (DA, BC, inventaires, avis Finance, arbitrages), les plus anciens d'abord
  validations: () => http.get('/api/appro/accueil/validations'),
}
