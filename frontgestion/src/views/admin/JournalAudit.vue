<script setup>
import { onMounted, reactive, ref, watch } from 'vue'
import { adminApi } from '@/api/admin'
import { dateHeure, etat } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'

const f = reactive({ q: '', module: '', du: '', au: '', resultat: '' })
const lignes = ref(null)
const erreur = ref('')
const modules = ref(['RH', 'APPROVISIONNEMENT'])
async function charger() {
  lignes.value = null
  try {
    lignes.value = await adminApi.audit({ ...f, limite: 300 })
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    lignes.value = []
  }
}

// Libellé et lien vers la fiche de l'entité tracée, quand l'écran existe
const FICHES = {
  DEMANDE_ACHAT: (id) => `/appro/demandes/${id}`,
  CONSULTATION: (id) => `/appro/consultations/${id}`,
  BON_COMMANDE: (id) => `/appro/commandes/${id}`,
}
const ENTITES = {
  DEMANDE_ACHAT: "Demande d'achat", CONSULTATION: 'Consultation', BON_COMMANDE: 'Bon de commande', RECEPTION: 'Réception',
  BON_RETOUR: 'Bon de retour', FACTURE: 'Facture', AVOIR: 'Avoir', PAIEMENT: 'Paiement', INVENTAIRE: 'Inventaire',
  ARTICLE: 'Article', TIERS: 'Fournisseur', RIB_TIERS: 'RIB fournisseur', TARIF_FOURNISSEUR: 'Tarif fournisseur',
  DEPOT: 'Dépôt', EMPLACEMENT: 'Emplacement', SITE: 'Site', ENTITE_LEGALE: 'Entité légale', SEUIL_STOCK: 'Seuil de stock',
  POLITIQUE_APPRO: 'Politique appro', MOUVEMENT_STOCK: 'Mouvement de stock',
}
const lienEntite = (j) => (j.idEntite && FICHES[j.typeEntite] ? FICHES[j.typeEntite](j.idEntite) : null)
onMounted(async () => {
  try { modules.value = await adminApi.auditModules() } catch { /* liste par défaut */ }
})
let minuteur
watch(f, () => { clearTimeout(minuteur); minuteur = setTimeout(charger, 300) })
onMounted(charger)
</script>

<template>
  <PageHeader titre="Journal d'audit" sous-titre="Toutes les actions qui modifient des données, avec leur auteur, la date et le résultat. Les 300 plus récentes selon les filtres." />
  <div class="filters">
    <input v-model="f.q" type="search" class="form-control form-control-sm search" placeholder="Utilisateur, action, adresse…" aria-label="Rechercher">
    <label class="small muted" for="du">Du</label><input id="du" v-model="f.du" type="date" class="form-control form-control-sm w-auto">
    <label class="small muted" for="au">au</label><input id="au" v-model="f.au" type="date" class="form-control form-control-sm w-auto">
    <div class="segment">
      <button type="button" :class="{ on: f.module === '' }" @click="f.module = ''">Tous modules</button>
      <button v-for="m in modules" :key="m" type="button" :class="{ on: f.module === m }" @click="f.module = m">{{ etat('audit', m).libelle }}</button>
    </div>
    <div class="segment">
      <button v-for="[k, l] in [['', 'Tout'], ['SUCCES', 'Réussies'], ['ECHEC', 'Refusées']]" :key="k" type="button" :class="{ on: f.resultat === k }" @click="f.resultat = k">{{ l }}</button>
    </div>
  </div>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <section class="panel">
    <Chargement v-if="lignes === null" />
    <Vide v-else-if="!lignes.length" titre="Aucune action" texte="Aucune action ne correspond à ces filtres." />
    <div v-else class="table-responsive">
      <table class="table table-sm">
        <thead><tr><th>Date</th><th>Module</th><th>Utilisateur</th><th>Action</th><th>Détail</th><th>Résultat</th></tr></thead>
        <tbody>
          <tr v-for="j in lignes" :key="j.id">
            <td class="nowrap">{{ dateHeure(j.dateAction) }}</td>
            <td><span class="status" :class="etat('audit', j.module || 'RH').ton">{{ etat('audit', j.module || 'RH').libelle }}</span></td>
            <td>{{ j.login || 'Anonyme' }}<span class="cell-sub">{{ j.adresseIp }}</span></td>
            <td class="cell-main">{{ j.action }}<span v-if="j.typeEntite" class="cell-sub">
                <RouterLink v-if="lienEntite(j)" :to="lienEntite(j)">{{ ENTITES[j.typeEntite] || j.typeEntite }} #{{ j.idEntite }}</RouterLink>
                <template v-else>{{ ENTITES[j.typeEntite] || j.typeEntite }}<template v-if="j.idEntite"> #{{ j.idEntite }}</template></template>
              </span></td>
            <td><code>{{ j.methode }} {{ j.chemin }}</code></td>
            <td><span class="status" :class="j.statutHttp < 400 ? 'ok' : j.statutHttp === 403 ? 'wait' : 'ko'">{{ j.statutHttp < 400 ? 'Réussie' : j.statutHttp === 403 ? 'Accès refusé' : `Refusée (${j.statutHttp})` }}</span></td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
