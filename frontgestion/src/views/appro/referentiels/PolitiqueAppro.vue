<script setup>
import { onMounted, ref } from 'vue'
import { politiqueApi } from '@/api/appro/politique'
import { useAuth } from '@/composables/useAuth'
import { useToast } from '@/composables/useToast'
import { dateHeure } from '@/utils/format'
import PageHeader from '@/components/ui/PageHeader.vue'
import Chargement from '@/components/ui/Chargement.vue'
import Vide from '@/components/ui/Vide.vue'
import Modal from '@/components/ui/Modal.vue'
import Icon from '@/components/ui/Icon.vue'

const { peut, a } = useAuth()
// Paramètres qui encadrent l'arbitrage du DG : modifiables par le DG seul (RG-REF-A08)
const CLES_RESERVEES_DG = ['seuil_arbitrage_dg_ar', 'categories_arbitrage_dg', 'seuil_ecart_inventaire_dg_ar']
const estDg = a('DG')
const modifiable = (p) => !CLES_RESERVEES_DG.includes(p.cle) || estDg
const toast = useToast()
const peutModifier = peut('appro.politique.gerer')

const parametres = ref(null)
const erreur = ref('')
const edition = ref(null) // { cle, valeur, description }
const erreurEdition = ref('')
const envoi = ref(false)

async function charger() {
  parametres.value = null
  try {
    parametres.value = await politiqueApi.lister()
    erreur.value = ''
  } catch (e) {
    erreur.value = e.message
    parametres.value = []
  }
}
onMounted(charger)

function ouvrir(p) {
  erreurEdition.value = ''
  edition.value = { cle: p.cle, valeur: p.valeur ?? '', description: p.description }
}

async function enregistrer() {
  if (!edition.value) return
  erreurEdition.value = ''
  envoi.value = true
  try {
    await politiqueApi.modifier(edition.value.cle, edition.value.valeur)
    toast.ok(`Paramètre ${edition.value.cle} mis à jour`)
    edition.value = null
    await charger()
  } catch (e) {
    erreurEdition.value = e.message
  } finally {
    envoi.value = false
  }
}
</script>

<template>
  <PageHeader titre="Politique & seuils d'approvisionnement"
              sous-titre="Seuils d'arbitrage, catégories sensibles, tolérances de contrôle et postes d'autorité (RG-REF-A08). Chaque modification est tracée dans le journal d'audit sans effet rétroactif." />

  <div v-if="!peutModifier" class="alert alert-light small">
    Consultation seule : le Responsable Approvisionnement consulte et propose les ajustements de seuils ; la Direction générale ou la Finance les valide et les applique.
  </div>
  <div v-if="erreur" class="alert alert-danger">{{ erreur }}</div>

  <section class="panel">
    <Chargement v-if="parametres === null" />
    <Vide v-else-if="!parametres.length" titre="Aucun paramètre" texte="La table politique_appro ne contient aucun paramètre." />
    <div v-else class="table-responsive">
      <table class="table">
        <thead><tr><th>Paramètre</th><th>Description</th><th>Valeur</th><th>Dernière mise à jour</th><th v-if="peutModifier"></th></tr></thead>
        <tbody>
          <tr v-for="p in parametres" :key="p.id">
            <td class="nowrap"><code>{{ p.cle }}</code></td>
            <td class="small">{{ p.description || '—' }}</td>
            <td class="nowrap"><b>{{ p.valeur || '—' }}</b></td>
            <td class="nowrap small muted">{{ dateHeure(p.dateModification) }}</td>
            <td v-if="peutModifier" class="right">
              <button v-if="modifiable(p)" type="button" class="btn btn-sm btn-light" @click="ouvrir(p)"><Icon name="edit" /> Modifier</button>
              <span v-else class="small muted">DG uniquement</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>

  <Modal v-if="edition" :titre="`Modifier ${edition.cle}`" @fermer="edition = null">
    <div v-if="erreurEdition" class="alert alert-danger">{{ erreurEdition }}</div>
    <p v-if="edition.description" class="small muted">{{ edition.description }}</p>
    <label class="form-label" for="val-pol">Valeur</label>
    <input id="val-pol" v-model="edition.valeur" type="text" class="form-control" maxlength="255">
    <template #pied>
      <button type="button" class="btn btn-light" @click="edition = null">Annuler</button>
      <button type="button" class="btn btn-primary" :disabled="envoi" @click="enregistrer">Enregistrer</button>
    </template>
  </Modal>
</template>
