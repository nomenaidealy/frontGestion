<script setup>
import { onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { inventairesApi } from '@/api/appro/inventaires'
import { stocksApi } from '@/api/appro/stocks'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { dateFr, ariary } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Statut from '@/components/ui/Statut.vue'
import Vide from '@/components/ui/Vide.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const route = useRoute()
const router = useRouter()
const { peut } = useAuth()
const toast = useToast()

const ETATS = [['', 'Tous les états'], ['OUVERT', 'Ouverts'], ['EN_COMPTAGE', 'En comptage'], ['RAPPROCHE', 'Rapprochés'],
  ['EN_VALIDATION', 'En validation DG'], ['CLOTURE', 'Clôturés'], ['ANNULE', 'Annulés']]

const etat = ref(route.query.etat || '')
const idDepot = ref(route.query.idDepot ? Number(route.query.idDepot) : '')
const depots = ref([])
const liste = ref(null)
const erreur = ref('')

const nouveau = ref(null) // { idDepot, perimetre, comptageAveugle, commentaire }
const erreurNouveau = ref('')
const envoi = ref(false)

async function charger() {
  liste.value = null
  router.replace({ query: { ...(etat.value && { etat: etat.value }), ...(idDepot.value && { idDepot: idDepot.value }) } })
  try {
    liste.value = await inventairesApi.lister({ etat: etat.value, idDepot: idDepot.value })
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    liste.value = []
  }
}
watch([etat, idDepot], charger)
onMounted(() => {
  charger()
  stocksApi.options().then((o) => { depots.value = o.depots }).catch(() => {})
})

function ouvrirNouveau() {
  nouveau.value = { idDepot: depots.value[0]?.id ?? null, perimetre: '', comptageAveugle: false, commentaire: '' }
  erreurNouveau.value = ''
}

async function creer() {
  if (!nouveau.value.idDepot) {
    erreurNouveau.value = 'Choisissez le dépôt à inventorier.'
    return
  }
  envoi.value = true
  try {
    const inv = await inventairesApi.creer({ ...nouveau.value, perimetre: nouveau.value.perimetre.trim() || null, commentaire: nouveau.value.commentaire.trim() || null })
    toast.ok(`Inventaire ${inv.reference} ouvert`)
    router.push(`/appro/inventaires/${inv.id}`)
  } catch (e) {
    erreurNouveau.value = e.message
  } finally {
    envoi.value = false
  }
}
</script>

<template>
  <PageHeader titre="Inventaires" sous-titre="La quantité théorique est figée au début du comptage. Un écart total supérieur au seuil (500 000 Ar par défaut) exige la validation du DG ; en dessous, le ResponsableAppro, la Finance ou le DG valide. Le DG peut donc valider tout inventaire ; l'auteur du comptage, jamais.">
    <button v-if="peut('appro.inventaires.gerer')" type="button" class="btn btn-primary" @click="ouvrirNouveau"><Icon name="plus" /> Nouvel inventaire</button>
  </PageHeader>

  <div class="filters">
    <select v-model="etat" class="form-select form-select-sm w-auto" aria-label="État">
      <option v-for="[k, l] in ETATS" :key="k" :value="k">{{ l }}</option>
    </select>
    <select v-model="idDepot" class="form-select form-select-sm w-auto" aria-label="Dépôt">
      <option value="">Tous les dépôts</option>
      <option v-for="d in depots" :key="d.id" :value="d.id">{{ d.code }} — {{ d.libelle }}</option>
    </select>
  </div>

  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>
  <section class="panel">
    <Chargement v-if="liste === null" />
    <Vide v-else-if="!liste.length" titre="Aucun inventaire" texte="Modifiez les filtres ou ouvrez un nouvel inventaire." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead>
          <tr><th>Référence</th><th>Dépôt</th><th>Date</th><th class="num">Lignes</th><th class="num">Écart absolu</th><th>État</th></tr>
        </thead>
        <tbody>
          <tr v-for="i in liste" :key="i.id" class="cliquable" @click="router.push(`/appro/inventaires/${i.id}`)">
            <td>
              <RouterLink :to="`/appro/inventaires/${i.id}`" class="cell-main text-decoration-none nowrap" @click.stop>{{ i.reference }}</RouterLink>
              <span class="cell-sub">{{ i.perimetre || 'Tout le dépôt' }}<template v-if="i.comptageAveugle"> · comptage aveugle</template> · par {{ i.createur }}</span>
            </td>
            <td>{{ i.depot }}</td>
            <td class="nowrap">{{ dateFr(i.dateInventaire) }}</td>
            <td class="num">{{ i.nbLignes }}</td>
            <td class="num">{{ ariary(i.ecartValeurAbsolu) }}<span v-if="i.validationDgRequise" class="cell-sub">validation DG</span></td>
            <td><Statut type="inventaire" :valeur="i.etat" /></td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <Modal v-if="nouveau" titre="Nouvel inventaire" @fermer="nouveau = null">
    <div v-if="erreurNouveau" class="alert alert-danger">{{ erreurNouveau }}</div>
    <div class="form-grid">
      <div class="full">
        <label class="form-label" for="ni-depot">Dépôt</label>
        <select id="ni-depot" v-model="nouveau.idDepot" class="form-select">
          <option v-for="d in depots" :key="d.id" :value="d.id">{{ d.code }} — {{ d.libelle }}</option>
        </select>
      </div>
      <div class="full">
        <label class="form-label" for="ni-perim">Périmètre (facultatif)</label>
        <input id="ni-perim" v-model="nouveau.perimetre" type="text" class="form-control" placeholder="Ex. : inventaire annuel, matières premières…">
        <div class="form-text">La photo théorique couvre tout le stock du dépôt au démarrage du comptage.</div>
      </div>
      <div class="full form-check">
        <input id="ni-aveugle" v-model="nouveau.comptageAveugle" type="checkbox" class="form-check-input">
        <label class="form-check-label" for="ni-aveugle">Comptage aveugle (les quantités théoriques restent masquées pendant le comptage)</label>
      </div>
      <div class="full">
        <label class="form-label" for="ni-com">Commentaire (facultatif)</label>
        <textarea id="ni-com" v-model="nouveau.commentaire" rows="2" class="form-control"></textarea>
      </div>
    </div>
    <template #pied>
      <button type="button" class="btn btn-light" @click="nouveau = null">Annuler</button>
      <button type="button" class="btn btn-primary" :disabled="envoi" @click="creer">Ouvrir l'inventaire</button>
    </template>
  </Modal>
</template>
